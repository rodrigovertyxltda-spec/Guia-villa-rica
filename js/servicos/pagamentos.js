// Serviço Pagamentos: assinatura e Tijolos avulsos.
// NESTA ENTREGA NÃO HÁ COBRANÇA: o app não movimenta dinheiro. O pagamento de verdade (Pix e cartão) ainda não
// está ligado; enquanto isso, o pedido é liberado pela senha de liberação (pedir → liberarComSenha).
// A senha só destrava; ninguém é cobrado. É uma conferência feita no aparelho: serve para ter o fluxo, não é
// proteção de verdade.
// Preços em reais e condições vêm de dados/tijolos.json (hoje: a definir). Este arquivo não tem número nenhum.
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import { creditar, extrato, tabelaDeTijolos } from '../permissoes.js';
import {
  tijolosDoPlano, plantasDoPlano, planoVigente, fimDoPlano, planoDaTabela, pacoteDaTabela, creditoDoPedido, precoDoPedido, PERIODOS,
  montarPedido, assinaturaDoPedido, planoPertoDoFim, situacaoDoPlano, movimento as montarMovimento, saldo as somarExtrato, TEXTO_LIBERADO_POR_SENHA,
} from '../nucleo/tijolos.js';
import { liberacaoValida, consegueConferir, conferirSenha, lerTentativas, esperaRestante, aposErro, ancorarEspera } from '../nucleo/liberacao.js';
import { lerInstalacao } from '../instalacao.js';
import * as tempo from '../tempo.js';

export const simulado = true;

const SEM_PLANO = Object.freeze({ plano: 'nenhum', periodo: null, desde: null, ate: null });

// Contagem de senhas erradas, guardada neste aparelho (chave "goi-liberacao-tentativas").
const CHAVE_DAS_TENTATIVAS = 'liberacao-tentativas';

// Meios de pagamento de verdade: ainda não estão ligados. Aparecem na tela como "em breve".
const MEIOS = Object.freeze([
  Object.freeze({ id: 'pix', nome: 'Pix', disponivel: false, aviso: 'em breve' }),
  Object.freeze({ id: 'cartao', nome: 'Cartão', disponivel: false, aviso: 'em breve' }),
]);

/**
 * Planos que existem, como estão em dados/tijolos.json.
 * @returns {Promise<{id: string, nome: string, tijolosPorMes: number, plantas3d: number, preco: number|null, precoAnual: number|null,
 *   incluso: string[], limites: Record<string, number>, sugerido: true}[]>} preco em centavos; null: a definir;
 *   plantas3d: plantas 3D incluídas por mês; limites[acao]: quantas vezes por mês a ação sai pelo custo de assinante
 *   (vazio = o plano não limita nada).
 */
export async function planos() {
  const tabela = await tabelaDeTijolos();
  return (Array.isArray(tabela.planos) ? tabela.planos : []).map((p) => ({
    id: p.id,
    nome: p.nome || p.id,
    tijolosPorMes: tijolosDoPlano(p.id, tabela),
    plantas3d: plantasDoPlano(p.id, tabela),
    preco: p.preco ?? null,
    precoAnual: p.precoAnual ?? null,
    incluso: Array.isArray(p.incluso) ? [...p.incluso] : [],
    limites: { ...(p.limites || {}) },
    sugerido: true,
  }));
}

/**
 * Tijolos avulsos que dá para comprar, como estão em dados/tijolos.json (lista "pacotes").
 * @returns {Promise<{id: string, tijolos: number, preco: number|null, rotulo: string, sugerido: true}[]>}
 */
export async function avulsos() {
  const tabela = await tabelaDeTijolos();
  return (Array.isArray(tabela.pacotes) ? tabela.pacotes : []).map((p) => ({
    id: p.id, tijolos: Math.max(0, Math.round(Number(p.tijolos) || 0)), preco: p.preco ?? null, rotulo: p.rotulo || `${p.tijolos} Tijolos avulsos`, sugerido: true,
  }));
}

/**
 * Situação da conta ativa.
 * @returns {Promise<{plano: 'nenhum'|'inicial'|'maior', periodo: 'mensal'|'anual'|null, desde: string|null, ate: string|null, assinante: boolean}>}
 *   plano: o que está valendo hoje (plano vencido já volta como 'nenhum').
 */
export async function estado() {
  const conta = await sessao.contaAtiva();
  const assinatura = (conta && conta.assinatura) || SEM_PLANO;
  const plano = planoVigente(assinatura, tempo.diaLocal());
  if (plano === 'nenhum') return { ...SEM_PLANO, assinante: false };
  return { plano, periodo: assinatura.periodo || null, desde: assinatura.desde || null, ate: assinatura.ate || null, assinante: true };
}

/**
 * Situação do plano da conta ativa para a tela de Tijolos: nome do plano, período, até quando vale, quantos dias
 * faltam e, quando o plano venceu, o último dia em que valeu (`venceuEm`).
 * @returns {Promise<{plano: 'nenhum'|'inicial'|'maior', nome: string, periodo: 'mensal'|'anual'|null, desde: string|null,
 *   ate: string|null, dias: number|null, venceuEm: string|null}>}
 */
export async function situacao() {
  const [conta, tabela] = await Promise.all([sessao.contaAtiva(), tabelaDeTijolos()]);
  return situacaoDoPlano(conta && conta.assinatura, tempo.diaLocal(), tabela);
}

/**
 * O plano da conta ativa está perto do fim? É o que o cartão de aviso da tela inicial mostra, nos sete dias
 * antes do fim (e no último dia).
 * @returns {Promise<{plano: 'inicial'|'maior', ate: string, dias: number}|null>} dias: quantos faltam (0 = acaba hoje)
 */
export async function avisoDeFim() {
  const conta = await sessao.contaAtiva();
  return planoPertoDoFim(conta && conta.assinatura, tempo.diaLocal());
}

/**
 * Meios de pagamento de verdade. Nenhum está ligado ainda: a tela mostra os dois como "em breve".
 * Devolve na hora (não é promessa), sempre uma cópia.
 * @returns {{id: 'pix'|'cartao', nome: string, disponivel: false, aviso: string}[]}
 */
export function meios() {
  return MEIOS.map((m) => ({ ...m }));
}

/**
 * Dá para liberar um pedido com a senha de liberação nesta instalação?
 * false quando dados/instalacao.json não traz a liberação (é o caso do repositório): a tela de pagamento diz
 * "pagamento ainda não disponível" e nada é liberado.
 * @returns {Promise<boolean>}
 */
export async function liberacaoDisponivel() {
  const { liberacao } = await lerInstalacao();
  return liberacaoValida(liberacao) && consegueConferir();
}

/**
 * Monta o pedido de Tijolos avulsos ou de plano, com o que a tabela diz. Não grava nada e não cobra nada:
 * é o que a tela mostra no resumo (o que é, valor sugerido, conta que recebe) antes do pagamento.
 * @param {{tipo: 'pacote'|'plano', item: string, periodo?: 'mensal'|'anual'}} escolha
 *   tipo 'pacote': Tijolos avulsos (item = id de um dos avulsos()); tipo 'plano': item = 'inicial'|'maior'
 *   (sem período, vale 'mensal').
 * @returns {Promise<{ok: true, motivo: null, id: string, tipo: 'pacote'|'plano', item: string, periodo: 'mensal'|'anual'|null,
 *   rotulo: string, tijolos: number, preco: number|null, dias: number|null, incluso: string[], sugerido: true,
 *   conta: string, contaNome: string, criadoEm: string, disponivel: boolean, meios: object[]}
 *   | {ok: false, motivo: 'sem-conta'|'item-desconhecido'}>}
 *   preco: centavos, ou null (a definir); dias: quanto tempo o plano vale a partir da liberação;
 *   disponivel: dá para liberar com a senha nesta instalação; meios: o mesmo que meios().
 */
export async function pedir(escolha) {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, motivo: 'sem-conta' };
  const base = montarPedido(escolha, await tabelaDeTijolos());
  if (!base) return { ok: false, motivo: 'item-desconhecido' };
  return {
    ok: true,
    motivo: null,
    id: dados.novoId(),
    ...base,
    conta: conta.id,
    contaNome: conta.nome || '',
    criadoEm: tempo.agora(),
    disponivel: await liberacaoDisponivel(),
    meios: meios(),
  };
}

// Liberações em ordem em TODAS as abas do aparelho (navigator.locks): a contagem de senhas erradas é lida e
// gravada por uma aba de cada vez, e quatro abas não conferem vinte senhas antes da espera.
const FILA_DA_LIBERACAO = 'goi-liberacao';

/** Id do movimento de crédito de um pedido: um pedido, um crédito. Só letras e números, como os ids do app. */
export function idDoCredito(pedidoId) {
  return `lib${pedidoId}`;
}

function recusa(motivo, espera = 0) {
  return { ok: false, motivo, espera, repetido: false, movimento: null, assinatura: null, comprovante: null };
}

function comprovanteDe(pedido, base, conta, movimento, assinatura, saldo) {
  return {
    pedido: pedido.id,
    tipo: base.tipo,
    item: base.item,
    periodo: base.periodo,
    rotulo: base.rotulo,
    tijolos: movimento.quantidade,
    preco: movimento.pedido ? movimento.pedido.preco : base.preco,
    conta: conta.id,
    contaNome: conta.nome || '',
    liberacao: 'senha',
    texto: TEXTO_LIBERADO_POR_SENHA,
    liberadoEm: movimento.criadoEm,
    ate: assinatura ? assinatura.ate : null,
    saldo,
  };
}

/**
 * Libera um pedido com a senha de liberação. Com a senha certa: credita os Tijolos do pedido e, no plano, grava
 * a assinatura (30 dias no mensal, 365 no anual, a partir de hoje; renovando o mesmo plano que ainda vale, a partir
 * do fim do atual), tudo em UMA transação. O movimento do extrato
 * sai com liberacao: 'senha' ("liberado por senha", com a data). Renovar um plano é liberar um pedido novo.
 *
 * Nada é liberado quando: a instalação não tem a liberação ('indisponivel'); a senha está errada ('senha-errada');
 * houve cinco erros seguidos e ainda não passaram 30 segundos ('espere', com `espera` em segundos).
 * Quantos Tijolos entram e o valor vêm sempre da tabela, nunca do pedido que a tela devolveu.
 * O mesmo pedido só credita UMA vez: liberar de novo devolve ok: true, repetido: true e o movimento que já existia.
 * @param {{id: string, tipo: 'pacote'|'plano', item: string, periodo?: 'mensal'|'anual'|null, conta?: string}} pedido o que pedir() devolveu
 * @param {string} senha como foi digitada (o app tira os espaços das pontas e passa para minúsculas)
 * @returns {Promise<{ok: boolean, motivo: null|'senha-errada'|'espere'|'indisponivel'|'sem-conta'|'item-desconhecido',
 *   espera: number, repetido: boolean, movimento: object|null,
 *   assinatura: {plano: string, periodo: string, desde: string, ate: string}|null,
 *   comprovante: {pedido: string, tipo: string, item: string, periodo: string|null, rotulo: string, tijolos: number,
 *     preco: number|null, conta: string, contaNome: string, liberacao: 'senha', texto: string, liberadoEm: string,
 *     ate: string|null, saldo: number}|null}>}
 */
export function liberarComSenha(pedido, senha) {
  return dados.emOrdemNoAparelho(FILA_DA_LIBERACAO, async () => {
    const conta = await sessao.contaAtiva();
    if (!conta) return recusa('sem-conta');
    if (!pedido || typeof pedido !== 'object' || !dados.idValido(pedido.id) || !dados.idValido(idDoCredito(pedido.id))) return recusa('item-desconhecido');
    // Os Tijolos entram na conta de quem pediu, e só ela libera.
    if (pedido.conta && pedido.conta !== conta.id) return recusa('sem-conta');
    const { liberacao } = await lerInstalacao();
    if (!liberacaoValida(liberacao) || !consegueConferir()) return recusa('indisponivel');
    const tabela = await tabelaDeTijolos();
    const base = montarPedido(pedido, tabela);
    if (!base) return recusa('item-desconhecido');

    const agora = tempo.milissegundos();
    const guardadas = lerTentativas(dados.local.ler(CHAVE_DAS_TENTATIVAS));
    // Relógio que voltou para trás não acaba a espera: ela passa a terminar 30 segundos depois de agora.
    const tentativas = ancorarEspera(guardadas, agora);
    if (tentativas.liberaEm !== guardadas.liberaEm) dados.local.gravar(CHAVE_DAS_TENTATIVAS, tentativas);
    const espera = esperaRestante(tentativas, agora);
    if (espera > 0) return recusa('espere', espera);
    // A tentativa conta como erro ANTES da conferência (que leva de meio a dois segundos no celular): fechar a
    // aba no meio, ou outra aba tentar junto, não deixa uma senha errada sem contar. Com a senha certa, zera.
    const seErrar = aposErro(tentativas, agora);
    dados.local.gravar(CHAVE_DAS_TENTATIVAS, seErrar.tentativas);
    if (!(await conferirSenha(senha, liberacao))) return recusa(seErrar.motivo, seErrar.espera);
    dados.local.apagar(CHAVE_DAS_TENTATIVAS);

    const alvo = `pedido/${pedido.id}`;
    const antes = await extrato(conta.id);
    const repetido = (jaLiberado, extratoAgora) => {
      const assinatura = base.tipo === 'plano' ? (conta.assinatura || null) : null;
      return { ok: true, motivo: null, espera: 0, repetido: true, movimento: jaLiberado, assinatura, comprovante: comprovanteDe(pedido, base, conta, jaLiberado, assinatura, somarExtrato(extratoAgora)) };
    };
    const jaLiberado = antes.find((m) => m && !m.removido && m.alvo === alvo && m.liberacao === 'senha');
    if (jaLiberado) return repetido(jaLiberado, antes);

    const linha = montarMovimento({
      // O id do movimento sai do id do pedido: duas abas (ou dois aparelhos que juntam os dados) liberando o
      // mesmo pedido gravam o MESMO movimento, e a gravação abaixo só acontece se ele ainda não existe.
      id: idDoCredito(pedido.id),
      conta: conta.id,
      obra: null,
      tipo: base.tipo === 'plano' ? 'plano' : 'compra',
      acao: null,
      quantidade: base.tijolos,
      liberacao: 'senha',
      pedido: { tipo: base.tipo, item: base.item, preco: base.preco },
      motivo: base.tipo === 'plano' ? `Tijolos do plano: ${base.rotulo}` : base.rotulo,
      alvo,
      quemNome: conta.nome || '',
      criadoEm: tempo.agora(),
    });
    const pares = [{ colecao: 'tijolos', doc: linha }];
    // A conta é lida de novo aqui para a assinatura entrar no documento como ele está agora. Renovar o mesmo plano
    // que ainda vale soma o prazo novo ao fim do atual (assinaturaDoPedido); outro plano substitui o atual.
    const contaAgora = base.tipo === 'plano' ? ((await dados.ler('contas', conta.id)) || conta) : conta;
    const assinatura = assinaturaDoPedido(base, tempo.diaLocal(), contaAgora.assinatura || null);
    if (base.tipo === 'plano') {
      if (!assinatura) return recusa('item-desconhecido');
      pares.push({ colecao: 'contas', doc: { ...contaAgora, assinatura } });
    }
    // O crédito e a assinatura entram juntos, em UMA transação: ou os dois, ou nenhum. E só se o movimento deste
    // pedido ainda não existe no banco (conferido dentro da mesma transação).
    const [marca, ...resto] = pares;
    const gravado = await dados.gravarComMarca(marca, resto, (atual) => !atual || atual.removido === true);
    if (!gravado.gravou) {
      const depois = await extrato(conta.id);
      const existente = depois.find((m) => m && m.id === linha.id) || (await dados.ler('tijolos', linha.id));
      return repetido(existente, depois);
    }
    const movimento = await dados.ler('tijolos', linha.id);
    const saldo = somarExtrato([...antes, movimento]);
    return { ok: true, motivo: null, espera: 0, repetido: false, movimento, assinatura, comprovante: comprovanteDe(pedido, base, conta, movimento, assinatura, saldo) };
  });
}

/**
 * Assina um plano SEM senha (simulação para teste e demonstração; a loja de Tijolos usa pedir + liberarComSenha).
 * Vale 30 dias (mensal) ou 365 (anual) a partir de hoje, e os Tijolos
 * do plano entram na conta. Assinar de novo o mesmo plano que ainda vale não faz nada.
 * @param {'inicial'|'maior'} plano
 * @param {'mensal'|'anual'} [periodo]
 * @returns {Promise<{ok: boolean, simulado: true, motivo?: 'sem-conta'|'plano-desconhecido'|'ja-tem'}>}
 */
export async function assinar(plano, periodo = 'mensal') {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, simulado: true, motivo: 'sem-conta' };
  const tabela = await tabelaDeTijolos();
  if (!planoDaTabela(plano, tabela) || !PERIODOS.includes(periodo)) return { ok: false, simulado: true, motivo: 'plano-desconhecido' };
  const hoje = tempo.diaLocal();
  if (planoVigente(conta.assinatura, hoje) === plano) return { ok: false, simulado: true, motivo: 'ja-tem' };
  const pedido = { tipo: 'plano', item: plano, periodo };
  await dados.alterar('contas', conta.id, { assinatura: { plano, periodo, desde: hoje, ate: fimDoPlano(hoje, periodo) } });
  await creditar(conta.id, creditoDoPedido(pedido, tabela), {
    tipo: 'plano',
    motivo: `Tijolos do plano: ${planoDaTabela(plano, tabela).nome || plano}`,
    pedido: { tipo: 'plano', item: plano, preco: precoDoPedido(pedido, tabela) },
  });
  return { ok: true, simulado: true };
}

/** Cancela a assinatura (simulado). Os Tijolos que a conta já tem continuam com ela. */
export async function cancelar() {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, simulado: true, motivo: 'sem-conta' };
  await dados.alterar('contas', conta.id, { assinatura: { ...SEM_PLANO } });
  return { ok: true, simulado: true };
}

/**
 * Põe Tijolos avulsos na conta SEM senha (simulação para teste e demonstração; a loja de Tijolos usa
 * pedir + liberarComSenha): entram os Tijolos do item escolhido.
 * @param {string} item id de um dos avulsos() (em dados/tijolos.json, lista "pacotes")
 * @returns {Promise<{ok: boolean, simulado: true, movimento?: object|null, motivo?: 'sem-conta'|'item-desconhecido'}>}
 */
export async function comprarAvulsos(item) {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, simulado: true, motivo: 'sem-conta' };
  const tabela = await tabelaDeTijolos();
  const linha = pacoteDaTabela(item, tabela);
  if (!linha) return { ok: false, simulado: true, motivo: 'item-desconhecido' };
  const pedido = { tipo: 'pacote', item: linha.id };
  const movimento = await creditar(conta.id, creditoDoPedido(pedido, tabela), {
    tipo: 'compra',
    motivo: linha.rotulo || 'Tijolos avulsos',
    pedido: { ...pedido, preco: precoDoPedido(pedido, tabela) },
  });
  return { ok: Boolean(movimento), simulado: true, movimento };
}
