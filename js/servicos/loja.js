// Serviço Loja: o "provedor" da Loja do app NESTA VERSÃO, que é só DEMONSTRAÇÃO.
// Nenhum dinheiro passa pelo app: o Pix é de mentira, o saldo é de demonstração e as lojas de exemplo são inventadas,
// menos a loja piloto (a Constrular, de Luziânia - GO, que autorizou a logo e as fotos), com estoque e preços de exemplo.
// Com dinheiro de verdade, o saldo que vira compra de terceiro, a divisão para a loja e a comissão ficam com um
// PROVEDOR DE PAGAMENTO AUTORIZADO, no servidor (contrato em docs/loja-servidor.md). Esta casca tem as mesmas operações
// do contrato (lojas, carrinho, fechar com chave de idempotência, agir no pedido, repasses), para a tela não mudar
// quando o servidor chegar.
//
// Onde fica: tudo numa chave local deste aparelho ("goi-loja-demo", js/dados.js local), FORA do banco do app. O banco
// só recebe a compra registrada na obra quando o cliente dá "Recebi" (coleção 'compras', a mesma do "Comprei").
// "Desligar o teste da loja" (Configurações) apaga a chave (apagarDemonstracao).
//
// Saldo de demonstração: um extrato no formato de js/nucleo/tijolos.js, com Tijolos "comprados" e "grátis do mês" de
// mentira (dados/loja.json, demonstracao), para mostrar a regra: só os comprados pagam produto de loja.

import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import { tabelaDeTijolos } from '../permissoes.js';
import { somarDias } from '../nucleo/datas.js';
import { movimento } from '../nucleo/tijolos.js';
import * as regras from '../nucleo/loja.js';

export const simulado = true;

const CHAVE = 'loja-demo';
const VERSAO = 1;

let configPronta = null;
let exemplosProntos = null;

function lerJson(pedido, caminho) {
  return pedido.then((r) => {
    if (!r.ok) throw new Error(`${caminho}: ${r.status}`);
    return r.json();
  });
}

/** dados/loja.json (comissão, brinde, raio padrão, saldo da demonstração), valores sugeridos. */
export function configuracao() {
  if (!configPronta) configPronta = lerJson(fetch(new URL('../../dados/loja.json', import.meta.url)), 'dados/loja.json').catch((e) => { configPronta = null; throw e; });
  return configPronta;
}

/** As lojas de exemplo (dados/loja-exemplo.json), marcadas exemplo. */
export function lojasDeExemplo() {
  if (!exemplosProntos) {
    exemplosProntos = lerJson(fetch(new URL('../../dados/loja-exemplo.json', import.meta.url)), 'dados/loja-exemplo.json')
      .then((d) => (Array.isArray(d.lojas) ? d.lojas : []).map((l) => ({ ...l, exemplo: true, todasAsCidades: true, itens: (l.itens || []).map((i) => ({ ...i, loja: l.id, acabou: i.acabou === true || !(i.quantidade > 0) })) })))
      .catch((e) => { exemplosProntos = null; throw e; });
  }
  return exemplosProntos;
}

/** O valor de um Tijolo do app em centavos (dados/tijolos.json): o MESMO do app, um valor só. */
export async function valorDoTijolo() {
  return (await tabelaDeTijolos()).valorDoTijolo;
}

// ───────────────────────── o estado da demonstração ─────────────────────────

function vazio() {
  return { versao: VERSAO, lojas: [], pedidos: [], contas: {} };
}

function ler() {
  const e = dados.local.ler(CHAVE);
  if (!e || typeof e !== 'object' || e.versao !== VERSAO) return vazio();
  return { lojas: Array.isArray(e.lojas) ? e.lojas : [], pedidos: Array.isArray(e.pedidos) ? e.pedidos : [], contas: e.contas && typeof e.contas === 'object' ? e.contas : {}, painel: e.painel && typeof e.painel === 'object' ? e.painel : null, versao: VERSAO };
}

function gravar(estado) {
  if (!dados.local.gravar(CHAVE, estado)) throw new Error('Não deu para guardar a demonstração da loja neste aparelho.');
}

/** Apaga tudo da demonstração da loja deste aparelho (as compras que entraram na obra ficam). */
export function apagarDemonstracao() {
  dados.local.apagar(CHAVE);
}

function daConta(estado, conta) {
  if (!estado.contas[conta]) estado.contas[conta] = { extrato: [], carrinho: null };
  return estado.contas[conta];
}

// O saldo de demonstração entra uma vez por conta, com ids fixos.
function garantirSaldo(estado, conta, config) {
  const c = daConta(estado, conta);
  if (c.extrato.length) return c;
  const agora = tempo.agora();
  const hoje = tempo.diaLocal();
  const demo = config.demonstracao || {};
  if (demo.tijolosComprados > 0) {
    c.extrato.push(movimento({ id: 'lojademocomprados', conta, tipo: 'compra', quantidade: demo.tijolosComprados, criadoEm: agora, motivo: 'Tijolos comprados (demonstração)', alvo: 'loja-demo/comprados' }));
  }
  if (demo.tijolosGratis > 0) {
    c.extrato.push(movimento({ id: 'lojademogratis', conta, tipo: 'gratis', quantidade: demo.tijolosGratis, criadoEm: agora, vence: somarDias(hoje, 29), motivo: 'Tijolos grátis do mês (demonstração)', alvo: 'loja-demo/gratis' }));
  }
  return c;
}

function diaDe(instante) {
  return tempo.diaLocal(instante);
}

/**
 * O saldo de demonstração da conta: o que paga loja (só os comprados) e o que não paga (grátis do mês e brinde).
 * @returns {Promise<{pagaLoja: number, naoPaga: number, usavel: number, extrato: object[]}>}
 */
export async function saldo(conta) {
  const config = await configuracao();
  const estado = ler();
  const c = garantirSaldo(estado, conta, config);
  gravar(estado);
  return { ...regras.saldoQuePagaLoja(c.extrato, tempo.diaLocal(), diaDe), extrato: [...c.extrato].reverse() };
}

function anotarNoExtrato(c, linha) {
  if (linha && !c.extrato.some((m) => m.id === linha.id)) c.extrato.push(linha);
}

// ───────────────────────── lojas e estoque ─────────────────────────

// O que o cliente vê do estoque: sem os itens que a loja desligou ("fora da vitrine").
function itensParaCliente(itens, lojaId) {
  return (itens || []).filter((i) => i.desligado !== true).map((i) => ({ ...i, loja: lojaId, acabou: i.acabou === true || !(i.quantidade > 0) }));
}

// As lojas de exemplo como o cliente vê: a loja piloto, quando o painel do lojista (#painel-loja) já abriu neste
// aparelho, mostra o estoque que o painel mexeu (a cópia guardada, com "origem" = id da loja de exemplo).
async function exemplosParaCliente(estado) {
  const exemplos = await lojasDeExemplo();
  const copias = new Map(estado.lojas.filter((l) => l.origem).map((l) => [l.origem, l]));
  return exemplos.map((l) => ({ ...l, itens: itensParaCliente(copias.has(l.id) ? copias.get(l.id).itens : l.itens, l.id) }));
}

/** Todas as lojas que atendem a cidade: as de exemplo e as cadastradas neste aparelho, com o estoque. */
export async function lojas({ cidade, uf } = {}) {
  const estado = ler();
  const exemplos = await exemplosParaCliente(estado);
  const minhas = estado.lojas.filter((l) => !l.origem).map((l) => ({ ...l, exemplo: false, itens: itensParaCliente(l.itens, l.id) }));
  return regras.lojasDaCidade([...minhas, ...exemplos], { cidade, uf });
}

/** Uma loja (exemplo ou deste aparelho), com o estoque, ou null. */
export async function loja(id) {
  const estado = ler();
  const minha = estado.lojas.find((l) => l.id === id && !l.origem);
  if (minha) return { ...minha, exemplo: false, itens: itensParaCliente(minha.itens, minha.id) };
  return (await exemplosParaCliente(estado)).find((l) => l.id === id) || null;
}

/** A loja cadastrada por esta conta neste aparelho (ou null). */
export function minhaLoja(conta) {
  return ler().lojas.find((l) => l.dono === conta) || null;
}

/**
 * Cadastra ou muda a loja da conta (cadastro curto). Valida com js/nucleo/loja.js (validarLoja).
 * @returns {Promise<{ok: boolean, erros: object, loja: object|null}>}
 */
export async function salvarLoja(conta, bruto) {
  const config = await configuracao();
  const r = regras.validarLoja(bruto, config);
  if (!r.ok) return r;
  const estado = ler();
  const atual = estado.lojas.find((l) => l.dono === conta);
  const pronta = { ...(atual || {}), ...r.loja, id: atual ? atual.id : `ml${dados.novoId()}`, dono: conta, itens: atual ? atual.itens || [] : [] };
  estado.lojas = [...estado.lojas.filter((l) => l.id !== pronta.id), pronta];
  gravar(estado);
  return { ok: true, erros: {}, loja: pronta };
}

function mudarEstoque(conta, fn) {
  const estado = ler();
  const minha = estado.lojas.find((l) => l.dono === conta);
  if (!minha) throw new Error('Cadastre a loja antes do estoque.');
  minha.itens = fn(minha.itens || []);
  gravar(estado);
  return minha;
}

/** Junta itens ao estoque (o que veio da lista colada ou do formulário). Mesmo nome e unidade: atualiza. */
export function porNoEstoque(conta, itens) {
  return mudarEstoque(conta, (atuais) => {
    const saida = [...atuais];
    for (const novo of itens) {
      const igual = saida.find((i) => regras.normalizarTexto(i.nome) === regras.normalizarTexto(novo.nome) && regras.unidadeNormal(i.unidade) === regras.unidadeNormal(novo.unidade));
      if (igual) Object.assign(igual, { ...novo, id: igual.id });
      else saida.push({ ...novo, id: `it${dados.novoId()}` });
    }
    return saida;
  });
}

/** Muda um item do estoque (preço, quantidade, acabou). Valida de novo. */
export function mudarItem(conta, itemId, mudancas) {
  let erro = null;
  mudarEstoque(conta, (atuais) => atuais.map((i) => {
    if (i.id !== itemId) return i;
    const r = regras.validarItem({ ...i, ...mudancas });
    if (!r.ok) {
      erro = r.erros[0];
      return i;
    }
    // O que a validação não conhece (seção, mínimo, fora da vitrine, origem do preço) continua no item.
    return { ...i, ...r.item, id: i.id, acabou: mudancas.acabou !== undefined ? mudancas.acabou === true : r.item.acabou };
  }));
  return erro ? { ok: false, erro } : { ok: true, erro: null };
}

/** Liga ou desliga o item na vitrine (desligado: a loja guarda o item, o cliente não vê). */
export function ligarItem(conta, itemId, ligado) {
  mudarEstoque(conta, (atuais) => atuais.map((i) => (i.id === itemId ? { ...i, desligado: !ligado } : i)));
}

/** Tira um item do estoque. */
export function tirarItem(conta, itemId) {
  mudarEstoque(conta, (atuais) => atuais.filter((i) => i.id !== itemId));
}

// ───────────────────────── carrinho ─────────────────────────

function novaChave() {
  return dados.idAleatorio(20);
}

/** O carrinho da conta: { chave, obra, linhas: [{ loja, item, quantidade, itemDaObra }] } (ou um vazio). */
export function carrinho(conta) {
  const c = ler().contas[conta];
  const atual = c && c.carrinho;
  return atual && Array.isArray(atual.linhas) ? atual : { chave: null, obra: null, linhas: [] };
}

function mudarCarrinho(conta, fn) {
  const estado = ler();
  const c = daConta(estado, conta);
  const atual = c.carrinho && Array.isArray(c.carrinho.linhas) ? c.carrinho : { chave: novaChave(), obra: null, linhas: [] };
  if (!regras.chaveValida(atual.chave)) atual.chave = novaChave();
  c.carrinho = fn(atual);
  gravar(estado);
  return c.carrinho;
}

/**
 * Põe produtos no carrinho (soma a quantidade quando já está).
 * @param {string} conta
 * @param {{loja: string, item: string, quantidade: number, itemDaObra?: string|null}[]} linhas
 * @param {{obra?: string|null}} [o] a obra de onde veio a lista (a compra entra nela no "Recebi")
 */
export function porNoCarrinho(conta, linhas, o = {}) {
  return mudarCarrinho(conta, (c) => {
    const saida = { ...c, obra: o.obra !== undefined ? o.obra : c.obra, linhas: [...c.linhas] };
    for (const l of linhas) {
      const q = Number(l.quantidade);
      if (!(q > 0)) continue;
      const igual = saida.linhas.find((x) => x.loja === l.loja && x.item === l.item);
      if (igual) igual.quantidade = Math.round((igual.quantidade + q) * 100) / 100;
      else saida.linhas.push({ loja: l.loja, item: l.item, quantidade: q, itemDaObra: l.itemDaObra || null });
    }
    return saida;
  });
}

/** Troca a quantidade de uma linha do carrinho (0 tira). */
export function quantidadeNoCarrinho(conta, loja, item, quantidade) {
  return mudarCarrinho(conta, (c) => ({ ...c, linhas: c.linhas.map((l) => (l.loja === loja && l.item === item ? { ...l, quantidade: Number(quantidade) } : l)).filter((l) => l.quantidade > 0) }));
}

/** Esvazia o carrinho (a chave nova vale para o próximo "Fechar"). */
export function esvaziarCarrinho(conta) {
  return mudarCarrinho(conta, () => ({ chave: novaChave(), obra: null, linhas: [] }));
}

/**
 * O carrinho montado por loja, com os produtos de agora (preço, estoque, nome) e as contas de cada parte.
 * @returns {Promise<{chave: string|null, obra: string|null, partes: {loja: object, linhas: object[], contas: object}[]}>}
 */
export async function carrinhoMontado(conta, tipo = 'entrega') {
  const c = carrinho(conta);
  const partes = [];
  for (const l of c.linhas) {
    let parte = partes.find((p) => p.loja.id === l.loja);
    if (!parte) {
      const lj = await loja(l.loja);
      if (!lj) continue;
      parte = { loja: lj, linhas: [] };
      partes.push(parte);
    }
    const item = (parte.loja.itens || []).find((i) => i.id === l.item);
    if (!item) continue;
    parte.linhas.push({ ...l, produto: item, preco: item.preco, quantidade: Math.min(l.quantidade, item.quantidade), pedida: l.quantidade });
  }
  for (const p of partes) p.contas = regras.contasDoPedido(p.linhas, p.loja, tipo);
  return { chave: c.chave, obra: c.obra, partes: partes.filter((p) => p.linhas.length) };
}

// ───────────────────────── fechar (o pagamento) ─────────────────────────

/**
 * Fecha o carrinho: um pedido por loja, pago com Tijolos do app comprados e/ou Pix (de demonstração). Idempotente pela
 * chave do carrinho: tocar duas vezes, ou recarregar e tocar de novo, devolve os MESMOS pedidos e não cobra de novo.
 * A leitura e a gravação acontecem sem nenhuma espera no meio (o armazenamento local é síncrono nesta aba).
 * @param {string} conta
 * @param {{chave: string, entrega: {tipo: 'entrega'|'retirada', endereco?: string}, tijolos: number|'tudo'|'nada'}} o
 * @returns {Promise<{ok: boolean, motivo: string|null, pedidos: object[], repetido: boolean, pagamento?: object}>}
 */
export async function fechar(conta, o) {
  const [config, valor] = await Promise.all([configuracao(), valorDoTijolo()]);
  const tipo = o.entrega && o.entrega.tipo === 'retirada' ? 'retirada' : 'entrega';
  const endereco = String(o.entrega && o.entrega.endereco || '').trim().slice(0, 300);
  if (tipo === 'entrega' && !endereco) return { ok: false, motivo: 'endereco', pedidos: [], repetido: false };
  if (!regras.chaveValida(o.chave)) return { ok: false, motivo: 'chave', pedidos: [], repetido: false };
  const montado = await carrinhoMontado(conta, tipo);
  // Daqui até gravar, nada espera: a conferência e a gravação andam juntas.
  const estado = ler();
  const jaFeitos = estado.pedidos.filter((p) => p.chave === o.chave && p.conta === conta);
  if (jaFeitos.length) return { ok: true, motivo: null, pedidos: jaFeitos, repetido: true };
  if (montado.chave !== o.chave) return { ok: false, motivo: 'carrinho-mudou', pedidos: [], repetido: false };
  if (!montado.partes.length) return { ok: false, motivo: 'vazio', pedidos: [], repetido: false };
  const minimo = montado.partes.find((p) => p.contas.abaixoDoMinimo);
  if (minimo) return { ok: false, motivo: 'minimo', loja: minimo.loja.nome, falta: minimo.contas.falta, pedidos: [], repetido: false };
  if (tipo === 'entrega' && montado.partes.some((p) => !(p.loja.entrega && p.loja.entrega.propria))) return { ok: false, motivo: 'sem-entrega', pedidos: [], repetido: false };
  const c = garantirSaldo(estado, conta, config);
  const s = regras.saldoQuePagaLoja(c.extrato, tempo.diaLocal(), diaDe);
  const pagamento = regras.repartirPagamento(montado.partes.map((p) => p.contas.total), { saldo: s.pagaLoja, tijolos: o.tijolos, valorDoTijolo: valor });
  if (!pagamento.ok) return { ok: false, motivo: pagamento.motivo, pedidos: [], repetido: false, saldo: s.pagaLoja };
  const agora = tempo.agora();
  const pedidos = montado.partes.map((p, i) => {
    const pedido = {
      id: regras.idDoPedido(o.chave, p.loja.id),
      chave: o.chave,
      conta,
      obra: montado.obra || null,
      loja: p.loja.id,
      lojaNome: p.loja.nome,
      lojaExemplo: p.loja.exemplo === true,
      itens: p.linhas.map((l) => ({
        item: l.item, nome: l.produto.nome, unidade: l.produto.unidade, categoria: l.produto.categoria, preco: l.preco,
        quantidade: l.quantidade, quantidadePedida: l.quantidade, garantia: l.produto.garantia || '', itemDaObra: l.itemDaObra || null,
      })),
      frete: p.contas.frete,
      prazoDias: p.loja.prazoDias,
      entrega: { tipo, endereco: tipo === 'entrega' ? endereco : '' },
      total: p.contas.total,
      pagamento: { ...pagamento.partes[i], valorDoTijolo: valor, provedor: 'demonstracao' },
      estornos: [],
      situacao: 'novo',
      linha: [{ situacao: 'novo', em: agora, quem: 'cliente', texto: 'Pedido feito e pago (demonstração)' }],
      comissao: { percentual: config.comissaoPercentual },
      problema: null,
      demonstracao: true,
      criadoEm: agora,
    };
    anotarNoExtrato(c, regras.movimentoDoPagamento({ pedido, conta, criadoEm: agora }));
    return pedido;
  });
  // O saldo nunca fica negativo: confere de novo antes de gravar.
  if (regras.saldoQuePagaLoja(c.extrato, tempo.diaLocal(), diaDe).pagaLoja < 0) return { ok: false, motivo: 'saldo', pedidos: [], repetido: false };
  estado.pedidos.push(...pedidos);
  c.carrinho = { chave: novaChave(), obra: null, linhas: [] };
  gravar(estado);
  return { ok: true, motivo: null, pedidos, repetido: false, pagamento };
}

// ───────────────────────── pedidos ─────────────────────────

/** Os pedidos que esta conta fez (do mais novo para o mais antigo). */
export function pedidosDoCliente(conta) {
  return ler().pedidos.filter((p) => p.conta === conta).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
}

/** Os pedidos recebidos pela loja (do mais novo para o mais antigo). */
export function pedidosDaLoja(lojaId) {
  return ler().pedidos.filter((p) => p.loja === lojaId).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
}

/** Um pedido pelo id (ou null). */
export function pedido(id) {
  return ler().pedidos.find((p) => p.id === id) || null;
}

/**
 * Uma ação no pedido (js/nucleo/loja.js, transicao). O que volta ao cliente sai pelo "provedor" (aqui, a
 * demonstração): os Tijolos voltam para os comprados do extrato de demonstração e o Pix "volta" de mentira. No
 * "Recebi": o repasse é liberado, o brinde entra (crédito de uso do app, vence) e a compra entra na obra.
 * @param {string} pedidoId
 * @param {string} acao
 * @param {{quem: 'loja'|'cliente', quantidades?: number[], texto?: string, registrarNaObra?: (compra: object) => Promise<void>}} o
 * @returns {Promise<{ok: boolean, motivo: string|null, pedido: object|null, devolvido: {tijolos: number, pix: number}|null}>}
 */
export async function agir(pedidoId, acao, o) {
  const [config, valor] = await Promise.all([configuracao(), valorDoTijolo()]);
  const estado = ler();
  const atual = estado.pedidos.find((p) => p.id === pedidoId);
  if (!atual) return { ok: false, motivo: 'pedido', pedido: null, devolvido: null };
  const agora = tempo.agora();
  const r = regras.transicao(atual, acao, { quem: o.quem, agora, quantidades: o.quantidades, texto: o.texto, fotos: o.fotos });
  if (!r.ok) return { ok: false, motivo: r.motivo, pedido: atual, devolvido: null };
  const novo = r.pedido;
  const c = daConta(estado, novo.conta);
  let devolvido = null;
  if (r.devolver > 0) {
    const d = regras.divisaoDoEstorno(novo, r.devolver, valor);
    const numero = (novo.estornos || []).length + 1;
    novo.estornos = [...(novo.estornos || []), { id: `${numero}`, tijolos: d.tijolos, pix: d.pix, valor: d.valor, motivo: acao, em: agora }];
    anotarNoExtrato(c, regras.movimentoDoEstorno({ pedido: novo, conta: novo.conta, tijolos: d.tijolos, numero, criadoEm: agora }));
    devolvido = { tijolos: d.tijolos, pix: d.pix };
  }
  if (r.liberaRepasse) {
    anotarNoExtrato(c, regras.movimentoDoBrinde({ pedido: novo, conta: novo.conta, criadoEm: agora, vence: somarDias(tempo.diaLocal(), Math.max(1, (config.brindeValidadeDias || 30) - 1)), config }));
    novo.brinde = regras.brindeDaCompra(config);
  }
  estado.pedidos = estado.pedidos.map((p) => (p.id === novo.id ? novo : p));
  gravar(estado);
  // A compra entra na obra (o banco do app) depois de gravar o pedido; uma vez só (id fixo).
  if (r.liberaRepasse && novo.obra && typeof o.registrarNaObra === 'function') {
    try {
      const id = `lc${novo.id}`.slice(0, 80);
      await o.registrarNaObra(regras.compraDaObra(novo, { id, obra: novo.obra, quem: o.quemId || novo.conta, quemNome: o.quemNome || '', data: tempo.diaLocal(), tabelaMes: o.tabelaMes || null }));
      const depois = ler();
      depois.pedidos = depois.pedidos.map((p) => (p.id === novo.id ? { ...p, compraNaObra: id } : p));
      gravar(depois);
      novo.compraNaObra = id;
    } catch (erro) {
      console.error('A compra não entrou na obra agora:', erro);
    }
  }
  return { ok: true, motivo: null, pedido: novo, devolvido };
}

/** O extrato de repasses da loja (demonstração). */
export async function repasses(lojaId) {
  return regras.extratoDeRepasses(pedidosDaLoja(lojaId), await configuracao());
}

// ───────────────────────── o painel do lojista (link #painel-loja) ─────────────────────────
// Pedido do dono (12/12/2026): um link só do lojista, para a loja piloto ver o lado dela. Quem abre o painel "é" a loja
// piloto neste aparelho: na primeira vez, o estoque dela é copiado para cá (para mexer em preço, quantidade e vitrine)
// e entram uns pedidos de exemplo, em situações variadas, espalhados pelos últimos 7 dias do relógio do app.

/** A conta (de mentira) que é dona da loja piloto no painel, só neste aparelho. */
export const DONO_DO_PAINEL = 'painelpiloto';

const CLIENTE_DE_EXEMPLO = 'clientedeexemplo';

// [dias atrás, horas atrás no dia, situação, entrega|retirada, [[item, quantidade], ...]]
const PEDIDOS_DO_PAINEL = Object.freeze([
  [0, 1, 'novo', 'entrega', [['c01', 20], ['c02', 2], ['c05', 500]]],
  [0, 3, 'novo', 'retirada', [['c33', 1], ['c35', 1]]],
  [1, 2, 'novo', 'entrega', [['c21', 2], ['c23', 6], ['c24', 12], ['c25', 8]]],
  [1, 5, 'confirmado', 'entrega', [['c29', 2], ['c31', 3], ['c32', 1]]],
  [2, 1, 'confirmado', 'retirada', [['c41', 2], ['c45', 2], ['c47', 4]]],
  [2, 4, 'separando', 'entrega', [['c38', 30], ['c12', 12], ['c41', 6]]],
  [3, 2, 'saiu', 'entrega', [['c01', 40], ['c03', 3], ['c08', 25]]],
  [4, 3, 'recebido', 'entrega', [['c13', 10], ['c14', 4], ['c15', 15], ['c17', 1]]],
  [5, 2, 'recebido', 'entrega', [['c01', 30], ['c02', 3], ['c06', 400]]],
  [6, 4, 'recebido', 'retirada', [['c42', 300], ['c43', 20]]],
  [6, 6, 'cancelado', 'entrega', [['c48', 1]]],
]);

const CAMINHO = Object.freeze({
  novo: [],
  confirmado: ['confirmado'],
  separando: ['confirmado', 'separando'],
  saiu: ['confirmado', 'separando', 'saiu'],
  recebido: ['confirmado', 'separando', 'saiu', 'entregue', 'recebido'],
  cancelado: ['cancelado'],
});

function pedidosDeExemploDoPainel(lojaPiloto, config, valor) {
  const agoraMs = tempo.milissegundos();
  const porId = new Map((lojaPiloto.itens || []).map((i) => [i.id, i]));
  return PEDIDOS_DO_PAINEL.map(([dias, horas, situacao, tipo, linhas], n) => {
    const quando = (k) => new Date(agoraMs - (dias * 24 + horas) * 3600000 + k * 40 * 60000).toISOString();
    const chave = `painelexemplo${String(n + 1).padStart(2, '0')}`;
    const itens = linhas.map(([id, q]) => porId.get(id)).filter(Boolean).map((i, k) => ({
      item: i.id, nome: i.nome, unidade: i.unidade, categoria: i.categoria, preco: i.preco,
      quantidade: linhas[k][1], quantidadePedida: linhas[k][1], garantia: '', itemDaObra: null,
    }));
    const contas = regras.contasDoPedido(itens, lojaPiloto, tipo);
    const tijolos = Math.min(300, Math.floor(contas.total / valor));
    const pedido = {
      id: regras.idDoPedido(chave, lojaPiloto.id),
      chave,
      conta: CLIENTE_DE_EXEMPLO,
      obra: null,
      loja: lojaPiloto.id,
      lojaNome: lojaPiloto.nome,
      lojaExemplo: true,
      itens,
      frete: contas.frete,
      prazoDias: lojaPiloto.prazoDias,
      entrega: { tipo, endereco: tipo === 'entrega' ? 'Endereço de exemplo' : '' },
      total: contas.total,
      pagamento: { tijolos, valorTijolos: tijolos * valor, pix: contas.total - tijolos * valor, valorDoTijolo: valor, provedor: 'demonstracao' },
      estornos: situacao === 'cancelado' ? [{ id: '1', tijolos, pix: contas.total - tijolos * valor, valor: contas.total, motivo: 'cancelar', em: quando(1) }] : [],
      situacao,
      linha: [
        { situacao: 'novo', em: quando(0), quem: 'cliente', texto: 'Pedido feito e pago (demonstração)' },
        ...CAMINHO[situacao].map((s, k) => ({ situacao: s, em: quando(k + 1), quem: ['recebido', 'cancelado'].includes(s) ? 'cliente' : 'loja', texto: regras.NOMES_DAS_SITUACOES[s] })),
      ],
      comissao: { percentual: config.comissaoPercentual },
      problema: null,
      demonstracao: true,
      exemploDoPainel: true,
      criadoEm: quando(0),
    };
    if (situacao === 'recebido') pedido.brinde = regras.brindeDaCompra(config);
    return pedido;
  });
}

/**
 * A loja piloto como a loja do painel, neste aparelho: na primeira vez, copia o estoque e põe os pedidos de exemplo.
 * @returns {Promise<object|null>}
 */
export async function lojaDoPainel() {
  const [exemplos, config, valor] = await Promise.all([lojasDeExemplo(), configuracao(), valorDoTijolo()]);
  const piloto = exemplos.find((l) => l.piloto === true);
  if (!piloto) return null;
  const estado = ler();
  let copia = estado.lojas.find((l) => l.dono === DONO_DO_PAINEL);
  let mudou = false;
  if (!copia) {
    copia = { ...piloto, dono: DONO_DO_PAINEL, origem: piloto.id, itens: (piloto.itens || []).map(({ loja: _loja, ...i }) => i) };
    estado.lojas.push(copia);
    mudou = true;
  }
  if (!estado.painel || !estado.painel.pedidosDeExemplo) {
    estado.pedidos.push(...pedidosDeExemploDoPainel(copia, config, valor).filter((p) => !estado.pedidos.some((x) => x.id === p.id)));
    estado.painel = { ...(estado.painel || {}), pedidosDeExemplo: tempo.agora() };
    mudou = true;
  }
  if (mudou) gravar(estado);
  return copia;
}

/**
 * Os números do painel: pedidos por situação, vendas dos últimos 7 dias (por dia), mais vendidos, estoque baixo e o
 * repasse a receber. Vendas = pedidos que não foram recusados nem cancelados, pelo dia em que o pedido foi feito.
 */
export async function resumoDoPainel(lojaId) {
  const config = await configuracao();
  const atual = ler();
  const pedidos = atual.pedidos.filter((p) => p.loja === lojaId);
  const minha = atual.lojas.find((l) => l.id === lojaId && l.dono === DONO_DO_PAINEL) || atual.lojas.find((l) => l.id === lojaId) || null;
  return regras.resumoDoPainel(pedidos, minha ? minha.itens || [] : [], config, { hoje: tempo.diaLocal(), diaDe: (i) => tempo.diaLocal(i) });
}

// A marca do modo painel (a mesma chave local que js/app.js grava ao abrir "#painel-loja").
const CHAVE_DO_PAINEL = 'loja-painel';

/** O modo "painel do lojista" está ligado neste aparelho? */
export function painelLigado() {
  return dados.local.ler(CHAVE_DO_PAINEL) === 'sim';
}

/** "Sair do painel": desliga o modo (o teste da loja continua ligado; os dados da demonstração ficam). */
export function sairDoPainel() {
  dados.local.apagar(CHAVE_DO_PAINEL);
}
