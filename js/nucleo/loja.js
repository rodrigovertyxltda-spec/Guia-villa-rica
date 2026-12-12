// A Loja do app: marketplace de material de obra e eletrodoméstico, pago com Tijolos do app ou Pix. Regras puras: sem
// tela, sem banco, sem rede (roda igual no Node e na tela).
//
// Decisões do dono (11/12/2026):
// - O preço aparece em Tijolos do app com o valor em real ao lado, sempre: "389 Tijolos (R$ 38,90)". O MESMO Tijolo do
//   app, com UM valor só: valorDoTijolo de dados/tijolos.json (centavos de um Tijolo). A loja cadastra o preço em real;
//   o número de Tijolos sai dele.
// - O cliente fecha de dois jeitos: Pix (em real) ou o saldo de Tijolos do app (inteiro, ou parte + Pix no resto).
// - Só Tijolos do app COMPRADOS pagam produto de loja. Os grátis do mês, os de brinde e os do plano (lotes do mês,
//   js/nucleo/tijolos.js, separarSaldo) e as boas-vindas de antes são crédito de uso do app: não pagam loja.
// - O dinheiro de verdade (saldo que vira compra de terceiro, divisão para a loja e comissão) fica com um PROVEDOR DE
//   PAGAMENTO AUTORIZADO, nunca com o app. Nesta versão não há servidor: tudo roda em DEMONSTRAÇÃO
//   (js/servicos/loja.js). O contrato do servidor está em docs/loja-servidor.md.
//
// Valores em centavos inteiros. Tijolos do app em inteiros (o preço em Tijolos pode ter fração quando o preço em real
// não é múltiplo do valor do Tijolo: a fração de um Tijolo vai no Pix).
//
// Loja:  { id, nome, cidade, uf, categorias: [id], entrega: { propria, raioKm, bairros: [texto] }, retirada,
//          frete (centavos), pedidoMinimo (centavos), prazoDias, exemplo, todasAsCidades?, dono (conta)|null }
// Item:  { id, loja, nome, categoria, unidade, preco (centavos), quantidade, acabou, foto (endereço data:)|null,
//          garantia (texto da loja, eletrodoméstico) }
// Pedido: { id, chave, conta, obra|null, loja, lojaNome, lojaExemplo, itens: [{ item, nome, unidade, categoria,
//          preco, quantidade, quantidadePedida, garantia }], frete, entrega: { tipo: 'entrega'|'retirada', endereco },
//          total, pagamento: { tijolos, valorTijolos, pix, valorDoTijolo, provedor }, estornos: [{ id, tijolos, pix,
//          valor, motivo, em }], situacao, linha: [{ situacao, em, quem, texto }], comissao: { percentual },
//          problema: { texto, em, situacao: 'aberto'|'resolvido', fotos?: string[] (até 3 ids de arquivo) }|null, brinde, compraNaObra, demonstracao, criadoEm }

import { arredondar, vezes, formatarReais, paraCentavos } from './dinheiro.js';
import { separarSaldo, movimento } from './tijolos.js';
import { somarDias } from './datas.js';

/** O que a loja vende (o cadastro escolhe uma ou mais). Eletrodoméstico é só uma categoria a mais. */
export const CATEGORIAS = Object.freeze([
  Object.freeze({ id: 'material', nome: 'Material de obra' }),
  Object.freeze({ id: 'eletrico', nome: 'Elétrico' }),
  Object.freeze({ id: 'hidraulico', nome: 'Hidráulico' }),
  Object.freeze({ id: 'acabamento', nome: 'Acabamento' }),
  Object.freeze({ id: 'ferramenta', nome: 'Ferramenta' }),
  Object.freeze({ id: 'eletrodomestico', nome: 'Eletrodoméstico' }),
]);
const IDS_DAS_CATEGORIAS = new Set(CATEGORIAS.map((c) => c.id));

/** Nome da categoria (ou o id). */
export function nomeDaCategoria(id) {
  const c = CATEGORIAS.find((x) => x.id === id);
  return c ? c.nome : String(id || '');
}

// Unidades: o jeito que a pessoa escreve → o jeito único. Unidade de contar (saco, un…) não tem fração.
const UNIDADES = Object.freeze({
  saco: ['saco', 'sacos', 'sc', 'sco'],
  un: ['un', 'und', 'unid', 'unidade', 'unidades', 'pc', 'peca', 'pecas', 'pç'],
  m: ['m', 'metro', 'metros', 'ml', 'm linear'],
  'm²': ['m2', 'm²', 'metro quadrado', 'metros quadrados'],
  'm³': ['m3', 'm³', 'metro cubico', 'metros cubicos'],
  kg: ['kg', 'quilo', 'quilos'],
  L: ['l', 'litro', 'litros', 'lt'],
  barra: ['barra', 'barras', 'br'],
  lata: ['lata', 'latas', 'galao', 'galoes', 'balde', 'baldes'],
  rolo: ['rolo', 'rolos'],
  milheiro: ['milheiro', 'mil', 'milheiros'],
  pacote: ['pacote', 'pacotes', 'pct', 'caixa', 'caixas', 'cx'],
  jogo: ['jogo', 'jogos', 'kit', 'kits', 'conjunto'],
});
const DE_CONTAR = new Set(['saco', 'un', 'barra', 'lata', 'rolo', 'milheiro', 'pacote', 'jogo']);

/** Texto sem acento, minúsculas, sem pontuação, um espaço entre as palavras. */
export function normalizarTexto(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9²³,.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** A unidade no jeito único ('saco', 'un', 'm', 'm²', 'm³', 'kg', 'L'…), ou '' quando não reconhece. */
export function unidadeNormal(unidade) {
  const t = normalizarTexto(unidade).replace(/[.,]/g, '').trim();
  if (!t) return '';
  for (const [unica, jeitos] of Object.entries(UNIDADES)) {
    if (jeitos.includes(t) || normalizarTexto(unica) === t) return unica;
  }
  return '';
}

/** Unidade de contar (saco, unidade, barra…): a quantidade é inteira. */
export function unidadeDeContar(unidade) {
  return DE_CONTAR.has(unidadeNormal(unidade));
}

// ───────────────────────── preço em Tijolos do app ─────────────────────────

function valorDe(valorDoTijolo) {
  const v = typeof valorDoTijolo === 'object' && valorDoTijolo ? valorDoTijolo.valorDoTijolo : valorDoTijolo;
  if (!Number.isSafeInteger(v) || v <= 0) throw new RangeError('valorDoTijolo precisa ser centavos inteiros maiores que zero (dados/tijolos.json)');
  return v;
}

/**
 * Quantos Tijolos do app vale um preço em real. Pode ter fração (no máximo 2 casas) quando o preço não é múltiplo do
 * valor do Tijolo.
 * @param {number} centavos
 * @param {number|{valorDoTijolo: number}} valorDoTijolo centavos de um Tijolo (dados/tijolos.json)
 */
export function precoEmTijolos(centavos, valorDoTijolo) {
  const v = valorDe(valorDoTijolo);
  return Math.round((arredondar(centavos) / v) * 100) / 100;
}

function numeroBr(n) {
  const arred = Math.round(Math.abs(n) * 100) / 100;
  const [inteiro, fracao = ''] = arred.toFixed(2).split('.');
  const resto = fracao.replace(/0+$/, '');
  return `${n < 0 ? '-' : ''}${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${resto ? `,${resto}` : ''}`;
}

/** "1 Tijolo", "1.000 Tijolos", "389,5 Tijolos". */
export function textoDeTijolos(n) {
  return n === 1 ? '1 Tijolo' : `${numeroBr(n)} Tijolos`;
}

/** O preço como a tela mostra, sempre com o real ao lado: "389 Tijolos (R$ 38,90)". */
export function textoDoPreco(centavos, valorDoTijolo) {
  return `${textoDeTijolos(precoEmTijolos(centavos, valorDoTijolo))} (${formatarReais(arredondar(centavos))})`;
}

/** Valor de uma linha: quantidade × preço, arredondado no centavo. */
export function totalDaLinha(preco, quantidade) {
  const q = Number(quantidade);
  if (!Number.isFinite(q) || q <= 0) return 0;
  return vezes(q, arredondar(preco));
}

/** A quantidade arrumada: inteira (para cima) nas unidades de contar; até 2 casas nas outras. */
export function quantidadeArrumada(quantidade, unidade) {
  const q = Number(quantidade);
  if (!Number.isFinite(q) || q <= 0) return 0;
  return unidadeDeContar(unidade) ? Math.ceil(q - 1e-9) : Math.round(q * 100) / 100;
}

/**
 * Os números de um pedido (ou de uma parte do carrinho de uma loja).
 * @param {{preco: number, quantidade: number}[]} itens
 * @param {{frete?: number, pedidoMinimo?: number}} loja
 * @param {'entrega'|'retirada'} [tipo] retirada não paga frete
 * @returns {{itens: number, frete: number, total: number, abaixoDoMinimo: boolean, falta: number}}
 */
export function contasDoPedido(itens, loja = {}, tipo = 'entrega') {
  const somaItens = (itens || []).reduce((t, l) => t + totalDaLinha(l.preco, l.quantidade), 0);
  const frete = tipo === 'retirada' ? 0 : Math.max(0, arredondar(Number(loja.frete) || 0));
  const minimo = Math.max(0, arredondar(Number(loja.pedidoMinimo) || 0));
  return { itens: somaItens, frete, total: somaItens + frete, abaixoDoMinimo: somaItens < minimo, falta: Math.max(0, minimo - somaItens) };
}

// ───────────────────────── divisão loja e comissão ─────────────────────────

/**
 * Quanto do pedido fica com a loja e quanto é a comissão da empresa. A comissão é sobre os itens (o frete vai inteiro
 * para a loja, salvo comissaoSobreFrete), arredondada no centavo; a loja fica com o resto: a soma bate sempre.
 * @param {{itens: number, frete: number}|object} pedido os números (contasDoPedido) ou o pedido
 * @param {{comissaoPercentual: number, comissaoSobreFrete?: boolean}} config dados/loja.json
 * @returns {{venda: number, comissao: number, loja: number, percentual: number}}
 */
export function dividirVenda(pedido, config) {
  const contas = Array.isArray(pedido && pedido.itens) ? contasDoPedido(pedido.itens, { frete: pedido.frete }, pedido.entrega && pedido.entrega.tipo) : pedido;
  const percentual = Number(config && config.comissaoPercentual);
  if (!Number.isFinite(percentual) || percentual < 0 || percentual > 100) throw new RangeError('comissaoPercentual fora de 0 a 100 (dados/loja.json)');
  const base = contas.itens + (config.comissaoSobreFrete ? contas.frete : 0);
  const comissao = arredondar((base * percentual) / 100);
  const venda = contas.itens + contas.frete;
  return { venda, comissao, loja: venda - comissao, percentual };
}

// ───────────────────────── saldo que paga loja ─────────────────────────

/**
 * O saldo que paga produto de loja: só os Tijolos do app comprados (separarSaldo de js/nucleo/tijolos.js), menos as
 * boas-vindas de antes (eram de graça e contam como comprados no app). Os do mês (grátis, brinde, plano) ficam de fora.
 * @param {object[]} movimentos extrato (do app ou o de demonstração)
 * @param {string} hoje dia local
 * @param {(instante: string) => string} [diaDe]
 * @returns {{pagaLoja: number, naoPaga: number, usavel: number}}
 */
export function saldoQuePagaLoja(movimentos, hoje, diaDe = null) {
  const s = separarSaldo(movimentos, hoje, diaDe);
  const boasVindas = (movimentos || []).filter((m) => m && !m.removido && m.tipo === 'boas-vindas').reduce((t, m) => t + Math.max(0, Math.round(Number(m.quantidade) || 0)), 0);
  const pagaLoja = Math.max(0, s.comprados - boasVindas);
  return { pagaLoja, naoPaga: Math.max(0, s.usavel - pagaLoja), usavel: s.usavel };
}

/**
 * Como o cliente paga: parte em Tijolos do app (inteiros, só comprados) e o resto no Pix. Nunca passa do saldo que paga
 * loja nem do total; a fração de um Tijolo vai no Pix.
 * @param {{total: number, saldo: number, tijolos: number|'tudo'|'nada', valorDoTijolo: number}} o
 *   saldo: saldoQuePagaLoja(...).pagaLoja; tijolos: quantos o cliente quer usar
 * @returns {{ok: boolean, motivo: null|'saldo'|'quantidade'|'total', tijolos: number, valorTijolos: number, pix: number,
 *   maximo: number}} maximo: o máximo de Tijolos que dá para usar neste pedido
 */
export function planoDePagamento(o) {
  const v = valorDe(o.valorDoTijolo);
  const total = arredondar(Number(o.total) || 0);
  if (total <= 0) return { ok: false, motivo: 'total', tijolos: 0, valorTijolos: 0, pix: 0, maximo: 0 };
  const saldo = Math.max(0, Math.floor(Number(o.saldo) || 0));
  const maximo = Math.min(saldo, Math.floor(total / v));
  let quer;
  if (o.tijolos === 'tudo') quer = maximo;
  else if (o.tijolos === 'nada' || o.tijolos === undefined || o.tijolos === null || o.tijolos === '') quer = 0;
  else quer = Number(o.tijolos);
  if (!Number.isInteger(quer) || quer < 0) return { ok: false, motivo: 'quantidade', tijolos: 0, valorTijolos: 0, pix: total, maximo };
  if (quer > saldo) return { ok: false, motivo: 'saldo', tijolos: quer, valorTijolos: 0, pix: total, maximo };
  const tijolos = Math.min(quer, maximo);
  const valorTijolos = tijolos * v;
  return { ok: true, motivo: null, tijolos, valorTijolos, pix: total - valorTijolos, maximo };
}

/**
 * Reparte os Tijolos do app que o cliente quer usar entre os pedidos de um carrinho (um por loja), na ordem: cada
 * pedido recebe o que cabe nele e o resto vai para o próximo.
 * @param {number[]} totais o total de cada pedido
 * @param {{saldo: number, tijolos: number|'tudo'|'nada', valorDoTijolo: number}} o
 * @returns {{ok: boolean, motivo: string|null, partes: {tijolos: number, valorTijolos: number, pix: number}[],
 *   tijolos: number, pix: number, maximo: number}}
 */
export function repartirPagamento(totais, o) {
  const v = valorDe(o.valorDoTijolo);
  const saldo = Math.max(0, Math.floor(Number(o.saldo) || 0));
  const maximo = Math.min(saldo, totais.reduce((t, x) => t + Math.floor(arredondar(x) / v), 0));
  let quer = o.tijolos === 'tudo' ? maximo : (o.tijolos === 'nada' || o.tijolos === '' || o.tijolos == null ? 0 : Number(o.tijolos));
  if (!Number.isInteger(quer) || quer < 0) return { ok: false, motivo: 'quantidade', partes: [], tijolos: 0, pix: 0, maximo };
  if (quer > saldo) return { ok: false, motivo: 'saldo', partes: [], tijolos: 0, pix: 0, maximo };
  quer = Math.min(quer, maximo);
  const partes = totais.map((total) => {
    const p = planoDePagamento({ total, saldo: quer, tijolos: 'tudo', valorDoTijolo: v });
    quer -= p.tijolos;
    return { tijolos: p.tijolos, valorTijolos: p.valorTijolos, pix: p.pix };
  });
  return { ok: true, motivo: null, partes, tijolos: partes.reduce((t, p) => t + p.tijolos, 0), pix: partes.reduce((t, p) => t + p.pix, 0), maximo };
}

// ───────────────────────── idempotência ─────────────────────────

const FORMATO_DA_CHAVE = /^[a-z0-9]{8,40}$/;

/** A chave de idempotência do carrinho é boa? (letras minúsculas e números, 8 a 40). */
export function chaveValida(chave) {
  return typeof chave === 'string' && FORMATO_DA_CHAVE.test(chave);
}

/**
 * O id do pedido de uma loja dentro de um "Fechar": sai da chave do carrinho e da loja. Tocar duas vezes em "Fechar"
 * (ou recarregar no meio) gera o MESMO id: o segundo toque acha o pedido já feito e não cobra de novo.
 */
export function idDoPedido(chave, lojaId) {
  if (!chaveValida(chave)) throw new TypeError('chave de idempotência inválida');
  const loja = String(lojaId || '').replace(/[^a-z0-9]/g, '').slice(0, 24);
  return `lp${chave}${loja}`.slice(0, 80);
}

/** Ids fixos dos movimentos do pedido no extrato: o pagamento, cada estorno e o brinde. */
export function idsDoPedido(pedidoId) {
  return { pagamento: `lpg${pedidoId}`.slice(0, 80), brinde: `lpb${pedidoId}`.slice(0, 80), estorno: (n) => `lpe${n}${pedidoId}`.slice(0, 80) };
}

/** O alvo do pagamento no extrato ('loja/<pedido>'): um pagamento por pedido. */
export function alvoDoPedido(pedidoId) {
  return `loja/${pedidoId}`;
}

/** O pagamento deste pedido já está no extrato? */
export function jaPago(movimentos, pedidoId) {
  const alvo = alvoDoPedido(pedidoId);
  return (movimentos || []).some((m) => m && !m.removido && m.tipo === 'gasto' && m.alvo === alvo);
}

/** O movimento do extrato que tira os Tijolos do app do pagamento (só dos comprados). null quando não usa Tijolos. */
export function movimentoDoPagamento({ pedido, conta, criadoEm }) {
  if (!pedido.pagamento || !(pedido.pagamento.tijolos > 0)) return null;
  return movimento({
    id: idsDoPedido(pedido.id).pagamento, conta, tipo: 'gasto', acao: 'loja', quantidade: -pedido.pagamento.tijolos, criadoEm,
    alvo: alvoDoPedido(pedido.id), soComprados: true, motivo: `Compra na loja: ${pedido.lojaNome}`,
  });
}

/** O movimento do estorno dos Tijolos do app de um pedido (voltam para os comprados). */
export function movimentoDoEstorno({ pedido, conta, tijolos, numero, criadoEm, motivo }) {
  if (!(tijolos > 0)) return null;
  return movimento({
    id: idsDoPedido(pedido.id).estorno(numero), conta, tipo: 'ajuste', acao: 'loja', quantidade: tijolos, criadoEm,
    estornoDe: idsDoPedido(pedido.id).pagamento, alvo: `loja-estorno/${pedido.id}/${numero}`, motivo: motivo || `Devolução da loja: ${pedido.lojaNome}`,
  });
}

/**
 * O brinde da compra: Tijolos do app de crédito de uso, como os grátis (um lote que vence, `vence`). Não pagam loja.
 * @param {{pedido: object, conta: string, criadoEm: string, hoje: string, config: object}} o
 */
export function movimentoDoBrinde({ pedido, conta, criadoEm, vence, config }) {
  const n = brindeDaCompra(config);
  if (!n) return null;
  return movimento({
    id: idsDoPedido(pedido.id).brinde, conta, tipo: 'gratis', acao: 'loja', quantidade: n, criadoEm, vence,
    alvo: `loja-brinde/${pedido.id}`, motivo: `Brinde da compra na loja (${pedido.lojaNome})`,
  });
}

/** Quantos Tijolos do app de brinde cada compra recebida dá (dados/loja.json, brindePorCompra). */
export function brindeDaCompra(config) {
  const n = Number(config && config.brindePorCompra);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

// ───────────────────────── estados do pedido ─────────────────────────

export const SITUACOES = Object.freeze(['novo', 'ajustado', 'confirmado', 'separando', 'saiu', 'pronto', 'entregue', 'recebido', 'recusado', 'cancelado']);

/** O nome de cada situação na tela. A chave 'separando' fica (pedidos guardados); na tela é "Separado", como o botão. */
export const NOMES_DAS_SITUACOES = Object.freeze({
  novo: 'Esperando a loja',
  ajustado: 'A loja mudou a quantidade',
  confirmado: 'Confirmado',
  separando: 'Separado',
  saiu: 'Saiu para entrega',
  pronto: 'Pronto para retirar',
  entregue: 'Entregue',
  recebido: 'Recebido',
  recusado: 'Recusado pela loja',
  cancelado: 'Cancelado',
});

/** Quantas fotos o "Avisar um problema" leva, no máximo. */
export const FOTOS_DO_PROBLEMA = 3;

/** Situações em que o pedido acabou (não muda mais, só o problema). */
export const SITUACOES_FINAIS = Object.freeze(['recebido', 'recusado', 'cancelado']);

// acao → { quem, de: [situações], para }
const TRANSICOES = Object.freeze({
  confirmar: { quem: 'loja', de: ['novo'], para: 'confirmado' },
  ajustar: { quem: 'loja', de: ['novo'], para: 'ajustado' },
  recusar: { quem: 'loja', de: ['novo'], para: 'recusado' },
  separar: { quem: 'loja', de: ['confirmado'], para: 'separando' },
  enviar: { quem: 'loja', de: ['separando'], para: 'saiu', entrega: 'entrega' },
  'pronto-retirar': { quem: 'loja', de: ['separando'], para: 'pronto', entrega: 'retirada' },
  entregar: { quem: 'loja', de: ['saiu', 'pronto'], para: 'entregue' },
  aceitar: { quem: 'cliente', de: ['ajustado'], para: 'confirmado' },
  cancelar: { quem: 'cliente', de: ['novo', 'ajustado'], para: 'cancelado' },
  recebi: { quem: 'cliente', de: ['saiu', 'pronto', 'entregue'], para: 'recebido' },
  problema: { quem: 'cliente', de: ['saiu', 'pronto', 'entregue', 'recebido'], para: null },
  resolver: { quem: 'loja', de: ['saiu', 'pronto', 'entregue', 'recebido'], para: null },
});

/** O nome do botão de cada ação. */
export const NOMES_DAS_ACOES = Object.freeze({
  confirmar: 'Confirmar o pedido',
  ajustar: 'Faltou: mudar a quantidade',
  recusar: 'Recusar',
  separar: 'Marcar como separado',
  enviar: 'Saiu para entrega',
  'pronto-retirar': 'Pronto para retirar',
  entregar: 'Entregue',
  aceitar: 'Aceitar a quantidade nova',
  cancelar: 'Cancelar o pedido',
  recebi: 'Recebi',
  problema: 'Avisar um problema',
  resolver: 'Problema resolvido',
});

/** O que já foi pago (o que entrou menos o que voltou), em centavos. */
export function pagoLiquido(pedido) {
  const p = pedido && pedido.pagamento ? pedido.pagamento : { valorTijolos: 0, pix: 0 };
  const voltou = (pedido.estornos || []).reduce((t, e) => t + (Number(e.valor) || 0), 0);
  return (p.valorTijolos || 0) + (p.pix || 0) - voltou;
}

/** O total do pedido pelas quantidades de agora (depois de um ajuste, o novo). */
export function totalDoPedido(pedido) {
  return contasDoPedido(pedido.itens, { frete: pedido.frete }, pedido.entrega && pedido.entrega.tipo).total;
}

/**
 * As ações que quem está na tela pode fazer neste pedido agora.
 * @param {object} pedido
 * @param {'loja'|'cliente'} quem
 */
export function acoesPossiveis(pedido, quem) {
  if (!pedido) return [];
  return Object.entries(TRANSICOES).filter(([acao, t]) => {
    if (t.quem !== quem || !t.de.includes(pedido.situacao)) return false;
    if (t.entrega && (pedido.entrega && pedido.entrega.tipo) !== t.entrega) return false;
    if (acao === 'problema') return !(pedido.problema && pedido.problema.situacao === 'aberto');
    if (acao === 'resolver') return Boolean(pedido.problema && pedido.problema.situacao === 'aberto');
    return true;
  }).map(([acao]) => acao);
}

/**
 * Muda o pedido por uma ação, se a regra deixa. Não grava: devolve o pedido novo e quanto devolver ao cliente.
 * - ajustar (loja): `quantidades` = nova quantidade de cada linha (pelo índice), de 0 até a pedida; o cliente aceita
 *   (devolve a diferença) ou cancela (devolve tudo);
 * - recusar (loja) e cancelar (cliente): devolve tudo o que foi pago;
 * - recebi (cliente): libera o repasse para a loja;
 * - problema (cliente, com `texto`): avisa a loja; o repasse fica retido até a loja dar "resolvido" (a devolução de
 *   dinheiro, quando houver, é feita pelo provedor: docs/loja-servidor.md).
 * @param {object} pedido
 * @param {string} acao
 * @param {{quem: 'loja'|'cliente', agora: string, quantidades?: number[], texto?: string}} o
 * @returns {{ok: boolean, motivo: string|null, pedido: object, devolver: number, liberaRepasse: boolean}}
 */
export function transicao(pedido, acao, o) {
  const t = TRANSICOES[acao];
  const nega = (motivo) => ({ ok: false, motivo, pedido, devolver: 0, liberaRepasse: false });
  if (!t) return nega('acao');
  if (t.quem !== o.quem) return nega('quem');
  if (!acoesPossiveis(pedido, o.quem).includes(acao)) return nega('situacao');
  const novo = structuredClone(pedido);
  novo.linha = [...(novo.linha || [])];
  const anotar = (texto) => novo.linha.push({ situacao: novo.situacao, em: o.agora, quem: o.quem, texto: texto || NOMES_DAS_SITUACOES[novo.situacao] });
  let devolver = 0;
  if (acao === 'ajustar') {
    const q = Array.isArray(o.quantidades) ? o.quantidades : [];
    let mudou = false;
    for (let i = 0; i < novo.itens.length; i += 1) {
      const linha = novo.itens[i];
      const pedida = Number(linha.quantidadePedida ?? linha.quantidade);
      const nova = q[i] === undefined ? linha.quantidade : Number(q[i]);
      if (!Number.isFinite(nova) || nova < 0 || nova > pedida + 1e-9) return nega('quantidade');
      if (Math.abs(nova - linha.quantidade) > 1e-9) mudou = true;
      linha.quantidadePedida = pedida;
      linha.quantidade = quantidadeArrumada(nova, linha.unidade) || 0;
      if (!unidadeDeContar(linha.unidade) && nova > 0) linha.quantidade = Math.round(nova * 100) / 100;
    }
    if (!mudou) return nega('ajuste-igual');
    if (!novo.itens.some((l) => l.quantidade > 0)) return nega('ajuste-vazio');
    novo.situacao = 'ajustado';
    anotar(`A loja mudou a quantidade: novo total ${formatarReais(totalDoPedido(novo))}`);
  } else if (acao === 'problema') {
    const texto = String(o.texto || '').trim().slice(0, 500);
    if (!texto) return nega('texto');
    // Até 3 fotos do problema (rodada 2: "sem foto não há prova"): os ids dos arquivos guardados no aparelho.
    const fotos = (Array.isArray(o.fotos) ? o.fotos : []).filter((f) => typeof f === 'string' && f).slice(0, FOTOS_DO_PROBLEMA);
    novo.problema = { texto, em: o.agora, situacao: 'aberto', ...(fotos.length ? { fotos } : {}) };
    novo.linha.push({ situacao: novo.situacao, em: o.agora, quem: 'cliente', texto: `Problema avisado: ${texto}` });
  } else if (acao === 'resolver') {
    novo.problema = { ...novo.problema, situacao: 'resolvido', resolvidoEm: o.agora };
    novo.linha.push({ situacao: novo.situacao, em: o.agora, quem: 'loja', texto: 'A loja deu o problema por resolvido' });
  } else {
    novo.situacao = t.para;
    if (acao === 'recusar' || acao === 'cancelar') devolver = pagoLiquido(novo);
    if (acao === 'aceitar') devolver = Math.max(0, pagoLiquido(novo) - totalDoPedido(novo));
    anotar(acao === 'aceitar' ? 'Você aceitou a quantidade nova' : null);
  }
  return { ok: true, motivo: null, pedido: novo, devolver, liberaRepasse: acao === 'recebi' };
}

/**
 * Quanto do que volta ao cliente sai em Tijolos do app e quanto no Pix: primeiro os Tijolos (voltam para os
 * comprados), depois o Pix, nunca mais do que entrou de cada um.
 * @returns {{tijolos: number, pix: number, valor: number}}
 */
export function divisaoDoEstorno(pedido, valor, valorDoTijolo) {
  const v = valorDe(valorDoTijolo);
  const pag = pedido.pagamento || { tijolos: 0, pix: 0 };
  const voltaramTijolos = (pedido.estornos || []).reduce((t, e) => t + (e.tijolos || 0), 0);
  const voltouPix = (pedido.estornos || []).reduce((t, e) => t + (e.pix || 0), 0);
  let resto = Math.max(0, arredondar(valor));
  const tijolos = Math.min(Math.max(0, (pag.tijolos || 0) - voltaramTijolos), Math.floor(resto / v));
  resto -= tijolos * v;
  const pix = Math.min(Math.max(0, (pag.pix || 0) - voltouPix), resto);
  return { tijolos, pix, valor: tijolos * v + pix };
}

// ───────────────────────── repasse à loja ─────────────────────────

/**
 * O repasse de um pedido para a loja (o provedor divide; aqui é a conta que a tela mostra).
 * situacao: 'aguardando' (pago, ainda não recebido), 'liberado' (o cliente deu "Recebi"), 'retido' (problema aberto)
 * ou 'sem-repasse' (recusado ou cancelado).
 */
export function repasseDoPedido(pedido, config) {
  const conta = dividirVenda({ itens: contasDoPedido(pedido.itens, { frete: pedido.frete }, pedido.entrega && pedido.entrega.tipo).itens, frete: pedido.entrega && pedido.entrega.tipo === 'retirada' ? 0 : (pedido.frete || 0) }, { ...config, comissaoPercentual: pedido.comissao && Number.isFinite(pedido.comissao.percentual) ? pedido.comissao.percentual : config.comissaoPercentual });
  let situacao = 'aguardando';
  if (pedido.situacao === 'recusado' || pedido.situacao === 'cancelado') situacao = 'sem-repasse';
  else if (pedido.problema && pedido.problema.situacao === 'aberto') situacao = 'retido';
  else if (pedido.situacao === 'recebido') situacao = 'liberado';
  return { ...conta, situacao, aReceber: situacao === 'sem-repasse' ? 0 : conta.loja };
}

export const NOMES_DO_REPASSE = Object.freeze({ aguardando: 'aguarda o "Recebi"', liberado: 'liberado', retido: 'retido: problema aberto', 'sem-repasse': 'sem repasse' });

/** O extrato de repasses da loja: uma linha por pedido e os totais. */
export function extratoDeRepasses(pedidos, config) {
  const linhas = (pedidos || []).map((p) => ({ pedido: p, ...repasseDoPedido(p, config) }));
  const soma = (sit, campo) => linhas.filter((l) => sit.includes(l.situacao)).reduce((t, l) => t + l[campo], 0);
  return {
    linhas,
    vendas: soma(['aguardando', 'liberado', 'retido'], 'venda'),
    comissao: soma(['aguardando', 'liberado', 'retido'], 'comissao'),
    liberado: soma(['liberado'], 'aReceber'),
    aguardando: soma(['aguardando', 'retido'], 'aReceber'),
  };
}

// ───────────────────────── o painel do lojista ─────────────────────────

/** Sem mínimo escolhido pela loja, o estoque fica baixo abaixo disto. */
export const MINIMO_PADRAO = 5;

/** O item está abaixo do mínimo? (Fora da vitrine não conta.) */
export function estoqueBaixo(item) {
  if (!item || item.desligado === true) return false;
  const minimo = Number.isFinite(item.minimo) ? item.minimo : MINIMO_PADRAO;
  return !(Number(item.quantidade) >= minimo);
}

/** O próximo dia útil depois de `dia` (sábado e domingo pulam): o dia do repasse na demonstração. */
export function proximoDiaUtil(dia) {
  let d = somarDias(dia, 1);
  while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = somarDias(d, 1);
  return d;
}

const SEM_VENDA = Object.freeze(['recusado', 'cancelado']);

/**
 * Os números do painel do lojista, a partir dos pedidos da loja e do estoque.
 * @param {object[]} pedidos os pedidos desta loja
 * @param {object[]} itens o estoque
 * @param {object} config dados/loja.json
 * @param {{hoje: string, diaDe: (instante: string) => string}} o
 */
export function resumoDoPainel(pedidos, itens, config, { hoje, diaDe }) {
  const conta = (sits) => pedidos.filter((p) => sits.includes(p.situacao)).length;
  const vendidos = pedidos.filter((p) => !SEM_VENDA.includes(p.situacao));
  const dias = [];
  for (let k = 6; k >= 0; k -= 1) {
    const dia = somarDias(hoje, -k);
    const doDia = vendidos.filter((p) => diaDe(p.criadoEm) === dia);
    dias.push({ dia, total: doDia.reduce((t, p) => t + totalDoPedido(p), 0), pedidos: doDia.length });
  }
  const porProduto = new Map();
  for (const p of vendidos) {
    for (const l of p.itens || []) {
      const chave = l.item || `${normalizarTexto(l.nome)}|${l.unidade}`;
      const atual = porProduto.get(chave) || { item: l.item || null, nome: l.nome, unidade: l.unidade, quantidade: 0, valor: 0 };
      atual.quantidade = Math.round((atual.quantidade + Number(l.quantidade || 0)) * 100) / 100;
      atual.valor += totalDaLinha(l.preco, l.quantidade);
      porProduto.set(chave, atual);
    }
  }
  const repasse = extratoDeRepasses(pedidos, config);
  return {
    novos: conta(['novo', 'ajustado']),
    aSeparar: conta(['confirmado', 'separando']),
    saindo: conta(['saiu', 'pronto']),
    dias,
    vendasDaSemana: dias.reduce((t, d) => t + d.total, 0),
    pedidosDaSemana: dias.reduce((t, d) => t + d.pedidos, 0),
    maisVendidos: [...porProduto.values()].sort((a, b) => b.valor - a.valor || b.quantidade - a.quantidade).slice(0, 5),
    estoqueBaixo: (itens || []).filter(estoqueBaixo).sort((a, b) => (a.quantidade || 0) - (b.quantidade || 0)),
    repasse: { liberado: repasse.liberado, aguardando: repasse.aguardando, dia: proximoDiaUtil(hoje) },
  };
}

// ───────────────────────── cadastro da loja e estoque ─────────────────────────

const PALAVRAS_DAS_CATEGORIAS = Object.freeze([
  ['eletrodomestico', ['geladeira', 'fogao', 'micro ondas', 'microondas', 'maquina de lavar', 'lavadora', 'ar condicionado', 'freezer', 'cooktop', 'forno', 'coifa', 'televisao', 'tv', 'aquecedor', 'lava loucas', 'secadora']],
  ['eletrico', ['fio', 'cabo', 'disjuntor', 'tomada', 'interruptor', 'lampada', 'eletroduto', 'quadro de luz', 'quadro de distribuicao', 'chuveiro', 'luminaria', 'conduite', 'fita isolante']],
  ['hidraulico', ['cano', 'tubo', 'pvc', 'registro', 'joelho', 'torneira', 'caixa d agua', 'caixa dagua', 'sifao', 'conexao', 'luva', 'te ', 'valvula', 'ralo', 'vaso', 'lavatorio', 'pia', 'cuba']],
  ['acabamento', ['piso', 'porcelanato', 'azulejo', 'revestimento', 'rejunte', 'tinta', 'massa corrida', 'selador', 'textura', 'rodape', 'gesso', 'argamassa colante', 'verniz', 'esmalte']],
  ['ferramenta', ['furadeira', 'martelo', 'serra', 'trena', 'nivel', 'colher de pedreiro', 'desempenadeira', 'alicate', 'chave de fenda', 'pa ', 'enxada', 'carrinho de mao', 'escada', 'esmerilhadeira', 'lixadeira', 'parafusadeira', 'broca', 'disco de corte']],
]);

/** A categoria pelo nome do produto (o padrão: material de obra). */
export function adivinharCategoria(nome) {
  const t = ` ${normalizarTexto(nome)} `;
  for (const [id, palavras] of PALAVRAS_DAS_CATEGORIAS) {
    if (palavras.some((p) => t.includes(` ${p.trim()} `) || t.includes(` ${p.trim()}s `))) return id;
  }
  return 'material';
}

const MAXIMO_DO_NOME = 120;
const MAXIMO_DE_ITENS = 2000;

/**
 * Confere um item do estoque e devolve a versão limpa. Preço em centavos (ou texto "38,90"); quantidade ≥ 0.
 * @returns {{ok: boolean, erros: string[], item: object|null}}
 */
export function validarItem(bruto) {
  const erros = [];
  const nome = String(bruto && bruto.nome || '').replace(/\s+/g, ' ').trim().slice(0, MAXIMO_DO_NOME);
  if (!nome) erros.push('Escreva o nome do produto.');
  const unidade = String(bruto && bruto.unidade || '').trim().slice(0, 20);
  if (!unidade) erros.push('Diga a unidade (saco, unidade, metro…).');
  const preco = typeof bruto.preco === 'number' ? arredondar(bruto.preco) : paraCentavos(String(bruto.preco ?? '').trim());
  if (preco === null || !Number.isSafeInteger(preco) || preco <= 0) erros.push('O preço precisa ser em real, maior que zero.');
  const qBruta = typeof bruto.quantidade === 'number' ? bruto.quantidade : Number(String(bruto.quantidade ?? '0').replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(qBruta) || qBruta < 0) erros.push('A quantidade em estoque precisa ser um número.');
  const categoria = IDS_DAS_CATEGORIAS.has(bruto.categoria) ? bruto.categoria : adivinharCategoria(nome);
  if (erros.length) return { ok: false, erros, item: null };
  return {
    ok: true,
    erros,
    item: {
      ...(bruto.id ? { id: bruto.id } : {}),
      nome,
      unidade,
      preco,
      quantidade: Math.round(qBruta * 100) / 100,
      categoria,
      acabou: bruto.acabou === true || qBruta === 0,
      foto: typeof bruto.foto === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(bruto.foto) && bruto.foto.length < 200000 ? bruto.foto : null,
      garantia: String(bruto.garantia || '').trim().slice(0, 200),
    },
  };
}

/**
 * Lê o estoque colado: uma linha por produto, campos separados por ";" (ou tabulação): nome; unidade; preço; quantidade
 * [; categoria]. Ex.: "cimento 50kg; saco; 38,90; 120". Linha vazia é pulada; linha que não dá para ler vai em `erros`.
 * @param {string} texto
 * @returns {{itens: object[], erros: {linha: number, texto: string, motivo: string}[]}}
 */
export function importarEstoque(texto) {
  const itens = [];
  const erros = [];
  const linhas = String(texto ?? '').split(/\r?\n/).slice(0, MAXIMO_DE_ITENS);
  linhas.forEach((bruta, i) => {
    const linha = bruta.trim();
    if (!linha) return;
    const partes = linha.split(/\s*[;\t]\s*/).map((p) => p.trim());
    if (partes.length < 4) {
      erros.push({ linha: i + 1, texto: linha.slice(0, 120), motivo: 'Faltam campos: nome; unidade; preço; quantidade.' });
      return;
    }
    const [nome, unidade, preco, quantidade, categoriaEscrita] = partes;
    const cat = categoriaEscrita ? CATEGORIAS.find((c) => normalizarTexto(c.nome) === normalizarTexto(categoriaEscrita) || c.id === normalizarTexto(categoriaEscrita)) : null;
    const r = validarItem({ nome, unidade, preco, quantidade, categoria: cat ? cat.id : undefined });
    if (r.ok) itens.push(r.item);
    else erros.push({ linha: i + 1, texto: linha.slice(0, 120), motivo: r.erros[0] });
  });
  return { itens, erros };
}

const UFS = new Set(['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO', 'EX']);

/**
 * Confere o cadastro curto da loja e devolve a versão limpa.
 * @returns {{ok: boolean, erros: Object<string, string>, loja: object|null}}
 */
export function validarLoja(bruto, config = {}) {
  const b = bruto || {};
  const erros = {};
  const nome = String(b.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (nome.length < 2) erros.nome = 'Escreva o nome da loja.';
  const cidade = String(b.cidade || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!cidade) erros.cidade = 'Diga a cidade.';
  const uf = String(b.uf || '').trim().toUpperCase();
  if (!UFS.has(uf)) erros.uf = 'Escolha o estado.';
  const categorias = [...new Set((Array.isArray(b.categorias) ? b.categorias : []).filter((c) => IDS_DAS_CATEGORIAS.has(c)))];
  if (!categorias.length) erros.categorias = 'Marque o que a loja vende.';
  const propria = b.entregaPropria === true || b.entregaPropria === 'sim';
  const raioBruto = String(b.raioKm ?? '').trim();
  const raio = raioBruto === '' ? (propria ? Number(config.raioDeEntregaPadraoKm) || null : null) : Number(raioBruto.replace(',', '.'));
  if (propria && raio !== null && (!Number.isFinite(raio) || raio <= 0 || raio > 300)) erros.raioKm = 'O raio vai de 1 a 300 km.';
  const bairros = String(b.bairros || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 40).map((x) => x.slice(0, 60));
  const centavos = (v, campo, texto) => {
    const t = String(v ?? '').trim();
    if (!t) return 0;
    const c = paraCentavos(t);
    if (c === null || c < 0) {
      erros[campo] = texto;
      return 0;
    }
    return c;
  };
  const frete = centavos(b.frete, 'frete', 'O frete é um valor em real.');
  const pedidoMinimo = centavos(b.pedidoMinimo, 'pedidoMinimo', 'O pedido mínimo é um valor em real.');
  const prazo = String(b.prazoDias ?? '').trim() === '' ? 1 : Number(b.prazoDias);
  if (!Number.isInteger(prazo) || prazo < 0 || prazo > 60) erros.prazoDias = 'O prazo vai de 0 a 60 dias.';
  if (Object.keys(erros).length) return { ok: false, erros, loja: null };
  return {
    ok: true,
    erros,
    loja: {
      ...(b.id ? { id: b.id } : {}),
      nome, cidade, uf, categorias,
      entrega: { propria, raioKm: propria ? raio : null, bairros: propria ? bairros : [] },
      retirada: b.retirada !== false && b.retirada !== 'nao',
      frete: propria ? frete : 0,
      pedidoMinimo,
      prazoDias: prazo,
      exemplo: false,
    },
  };
}

/** As lojas que atendem esta cidade (as de exemplo da demonstração aparecem em qualquer cidade). */
export function lojasDaCidade(lojas, { cidade, uf } = {}) {
  const c = normalizarTexto(cidade);
  const u = String(uf || '').toUpperCase();
  return (lojas || []).filter((l) => l && (l.todasAsCidades || !c || (normalizarTexto(l.cidade) === c && (!u || l.uf === u))));
}

// ───────────────────────── a lista da obra × o estoque das lojas ─────────────────────────

const PALAVRAS_VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'para', 'e', 'em', 'a', 'o', 'tipo', 'total', 'peso', 'volume', 'area', 'saco', 'jogo', 'un', 'kg', 'm', 'l']);

function palavras(texto) {
  return normalizarTexto(texto).replace(/[(),]/g, ' ').split(' ')
    .filter((p) => p && !PALAVRAS_VAZIAS.has(p) && !/^\d+([.,]\d+)?$/.test(p))
    .map((p) => (p.length > 4 && p.endsWith('s') ? p.slice(0, -1) : p));
}

/** Quão bem o produto da loja casa com a linha da lista (0 a 1). A primeira palavra da linha precisa estar nele. */
export function notaDoCasamento(linha, item) {
  const daLinha = palavras(linha.descricao || linha.nome);
  if (!daLinha.length) return 0;
  const doItem = new Set(palavras(item.nome));
  if (!doItem.has(daLinha[0])) return 0;
  const ul = unidadeNormal(linha.unidade);
  const ui = unidadeNormal(item.unidade);
  if (ul && ui && ul !== ui) return 0;
  const iguais = daLinha.filter((p) => doItem.has(p)).length;
  return iguais / Math.max(daLinha.length, 1);
}

/**
 * Casa cada linha da lista da obra com o estoque das lojas, por nome, unidade e categoria. O que nenhuma loja tem fica
 * em `semLoja` ("sem loja agora").
 * @param {{descricao: string, unidade: string, quantidade: number, item?: string|null}[]} linhas
 * @param {{loja: object, itens: object[]}[]} estoques uma entrada por loja (só itens que não acabaram contam)
 * @returns {{porLoja: {loja: object, achados: {indice: number, linha: object, item: object, quantidade: number,
 *   parcial: boolean, nota: number}[], total: number}[], semLoja: {indice: number, linha: object}[]}}
 */
export function casarLista(linhas, estoques) {
  const porLoja = (estoques || []).map(({ loja, itens }) => {
    const achados = [];
    (linhas || []).forEach((linha, indice) => {
      let melhor = null;
      for (const item of itens || []) {
        if (!item || item.acabou || !(item.quantidade > 0)) continue;
        const nota = notaDoCasamento(linha, item);
        if (nota >= 0.5 && (!melhor || nota > melhor.nota || (nota === melhor.nota && item.preco < melhor.item.preco))) melhor = { item, nota };
      }
      if (!melhor) return;
      const quer = quantidadeArrumada(linha.quantidade, melhor.item.unidade) || 1;
      const quantidade = Math.min(quer, melhor.item.quantidade);
      achados.push({ indice, linha, item: melhor.item, quantidade, parcial: quantidade < quer, nota: melhor.nota });
    });
    return { loja, achados, total: achados.reduce((t, a) => t + totalDaLinha(a.item.preco, a.quantidade), 0) };
  }).filter((l) => l.achados.length)
    .sort((a, b) => b.achados.length - a.achados.length || a.total - b.total);
  const achadas = new Set(porLoja.flatMap((l) => l.achados.map((a) => a.indice)));
  const semLoja = (linhas || []).map((linha, indice) => ({ indice, linha })).filter((x) => !achadas.has(x.indice));
  return { porLoja, semLoja };
}

/**
 * Divide a lista entre as lojas: cada linha vai para a loja que a tem mais barata.
 * @returns {{loja: object, achados: object[], total: number}[]}
 */
export function dividirEntreLojas(casamento) {
  const escolha = new Map();
  for (const l of casamento.porLoja) {
    for (const a of l.achados) {
      const atual = escolha.get(a.indice);
      const valor = a.item.preco;
      if (!atual || valor < atual.achado.item.preco) escolha.set(a.indice, { loja: l.loja, achado: a });
    }
  }
  const grupos = new Map();
  for (const { loja, achado } of escolha.values()) {
    if (!grupos.has(loja.id)) grupos.set(loja.id, { loja, achados: [], total: 0 });
    const g = grupos.get(loja.id);
    g.achados.push(achado);
    g.total += totalDaLinha(achado.item.preco, achado.quantidade);
  }
  return [...grupos.values()].sort((a, b) => b.total - a.total);
}

// ───────────────────────── a compra entra na obra ─────────────────────────

/**
 * A compra registrada na obra (coleção 'compras', a mesma do "Comprei") quando o cliente dá "Recebi": loja, itens e
 * valor, para o orçamento, a planilha e o material do mês verem.
 * @param {object} pedido
 * @param {{id: string, obra: string, quem: string, quemNome: string, data: string, tabelaMes?: string|null}} o
 */
export function compraDaObra(pedido, o) {
  const itens = pedido.itens.filter((l) => l.quantidade > 0).map((l) => ({
    item: l.itemDaObra || null, codigo: '', descricao: l.nome, unidade: l.unidade, quantidade: l.quantidade, valor: totalDaLinha(l.preco, l.quantidade),
  }));
  const frete = pedido.entrega && pedido.entrega.tipo === 'retirada' ? 0 : (pedido.frete || 0);
  if (frete > 0) itens.push({ item: null, codigo: '', descricao: 'Frete', unidade: 'un', quantidade: 1, valor: frete });
  return {
    id: o.id,
    obra: o.obra,
    cotacao: null,
    proposta: null,
    loja: null,
    lojaNome: pedido.lojaNome,
    tipo: 'material',
    itens,
    valor: itens.reduce((t, l) => t + l.valor, 0),
    data: o.data,
    nota: null,
    situacaoFiscal: 'sem-nota',
    tabelaMes: o.tabelaMes || null,
    recebimento: { por: o.quem, porNome: o.quemNome, foto: null, quando: o.data },
    devolucao: null,
    quem: o.quem,
    quemNome: o.quemNome,
    pedidoDaLoja: pedido.id,
    demonstracao: pedido.demonstracao === true,
  };
}
