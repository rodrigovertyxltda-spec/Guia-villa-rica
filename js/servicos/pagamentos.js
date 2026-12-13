// Serviço Pagamentos: assinatura e Tijolos do app avulsos.
// NESTA ENTREGA NÃO HÁ COBRANÇA: o app não movimenta dinheiro. O pagamento de verdade (Pix e cartão) ainda não
// está ligado; enquanto isso, o pedido é liberado pela senha de liberação (pedir → liberarComSenha).
// A senha só destrava; ninguém é cobrado. É uma conferência feita no aparelho: serve para ter o fluxo, não é
// proteção de verdade.
// Preços sugeridos em reais, Tijolos do app, limites e condições vêm de dados/tijolos.json. Este arquivo não tem
// número nenhum.
// Plano: os Tijolos do app entram por ciclo de 30 dias. O ciclo 1 entra na liberação, junto com a assinatura;
// os outros (no anual) entram com creditarCiclosPendentes, na abertura do app e antes de gastar.
// Planos (modelo de 12/12/2026): Básico, Obra e Premium, em mensal, semestral e anual; os Tijolos do app do plano
// acumulam até o teto (planoAcumula) e valem 90 dias depois do fim. Os planos antigos (Plano Básico de antes, id
// 'inicial', e Plano Construtor) continuam para quem já tem, até o fim do que pagou, mas não se assinam nem se renovam.
// MODO SERVIDOR (o endereço do servidor do app preenchido; vazio, tudo como acima): o saldo e o extrato vêm do
// servidor (com uma cópia no aparelho para mostrar sem internet), a compra é por Pix ou cartão (o servidor cria a
// cobrança e o provedor confirma), e a liberação por senha não existe. Valores e Tijolos do app vêm sempre da tabela
// do servidor, nunca do app. Nenhuma senha vai para o servidor. O saldo que vale é o do servidor: a leitura por IA
// (lerComIANoServidor) e as ações pagas cobram lá, nunca no aparelho. Toda chamada tem prazo; os tempos vêm de
// js/servicos/ia.js (TEMPOS_DO_SERVIDOR), que fala com o servidor pelo cliente único (js/servicos/auth.js).
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import { creditar, extrato, tabelaDeTijolos, creditarCiclosPendentes as creditarPendentesDaConta } from '../permissoes.js';
import {
  tijolosDoPlano, plantasDoPlano, planoVigente, planoAVenda, pacoteDaTabela, creditoDoPedido, precoDoPedido, PERIODOS,
  montarPedido, planoPertoDoFim, situacaoDoPlano, movimento as montarMovimento, separarSaldo, liberacaoDoPedido,
  TEXTO_LIBERADO_POR_SENHA, idDoCredito, alvoDoCiclo, itemForaDaTabela, NOMES_DOS_TIPOS, tijolosVencem, tetoDoPlano,
  partesDoPedido, creditoDaParte, nomeDoPacote,
} from '../nucleo/tijolos.js';
import { liberacaoValida, consegueConferir, conferirSenha, lerTentativas, esperaRestante, aposErro, ancorarEspera } from '../nucleo/liberacao.js';
import { lerInstalacao, linkSeguro } from '../instalacao.js';
import * as tempo from '../tempo.js';
import { servidor, estado as estadoDaIA } from './ia.js';
import { folhaDeTrava, folhaDaPrimeiraCompra, TITULO_DO_CONVIDADO } from '../nucleo/tijolos.js';
import { abrirFolhaDeTrava } from '../ui.js';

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
 * Planos à venda, como estão em dados/tijolos.json (lista "planos"; os planos antigos não entram).
 * @returns {Promise<{id: string, nome: string, tijolosPorMes: number, tijolosVencem: boolean, plantas3d: number,
 *   preco: number|null, precoSemestral: number|null, precoAnual: number|null, textoSemestral: string, textoAnual: string,
 *   logoNoRelatorio: boolean, incluso: string[], teto: number|null, limites: Record<string, number>, sugerido: true}[]>}
 *   preco (o mensal), precoSemestral e precoAnual em centavos; null: a definir (precoSemestral null também quando a
 *   tabela não vende o semestral); tijolosPorMes: Tijolos do app a cada ciclo de 30 dias; tijolosVencem: eles não
 *   acumulam (modelo de antes); teto: quantos Tijolos do app do plano a conta guarda (null: sem teto);
 *   plantas3d: plantas 3D incluídas por ciclo;
 *   limites[acao]: o uso justo: quantas vezes por ciclo a ação sai pelo custo de assinante (vazio = o plano não
 *   limita nada).
 */
export async function planos() {
  const tabela = await tabelaDeTijolos();
  return (Array.isArray(tabela.planos) ? tabela.planos : []).filter((p) => p && planoAVenda(p.id, tabela)).map((p) => ({
    id: p.id,
    nome: p.nome || p.id,
    tijolosPorMes: tijolosDoPlano(p.id, tabela),
    tijolosVencem: tijolosVencem(p.id, tabela),
    plantas3d: plantasDoPlano(p.id, tabela),
    preco: p.preco ?? null,
    precoSemestral: p.precoSemestral ?? null,
    precoAnual: p.precoAnual ?? null,
    semestral: Object.hasOwn(p, 'precoSemestral'),
    textoSemestral: typeof p.textoSemestral === 'string' ? p.textoSemestral : '',
    textoAnual: typeof p.textoAnual === 'string' ? p.textoAnual : '',
    teto: tetoDoPlano(p.id, tabela),
    logoNoRelatorio: p.logoNoRelatorio === true,
    incluso: Array.isArray(p.incluso) ? [...p.incluso] : [],
    limites: { ...(p.limites || {}) },
    sugerido: true,
  }));
}

/**
 * Tijolos do app avulsos que dá para comprar, como estão em dados/tijolos.json (lista "pacotes").
 * @returns {Promise<{id: string, tijolos: number, preco: number|null, rotulo: string, nome: string, pagamento: string[], sugerido: true}[]>}
 *   pagamento: como o pacote pode ser pago quando o pagamento de verdade for ligado ('pix', 'cartao');
 *   nome: o nome curto, sem o "dá N cotações" do rótulo (regras.nomeDoPacote).
 */
export async function avulsos() {
  const tabela = await tabelaDeTijolos();
  return (Array.isArray(tabela.pacotes) ? tabela.pacotes : []).map((p) => {
    const tijolos = Math.max(0, Math.round(Number(p.tijolos) || 0));
    return {
      id: p.id,
      tijolos,
      preco: p.preco ?? null,
      rotulo: p.rotulo || `${tijolos} ${NOMES_DOS_TIPOS.compra}`,
      nome: nomeDoPacote(p),
      pagamento: Array.isArray(p.pagamento) ? p.pagamento.filter((m) => MEIOS.some((meio) => meio.id === m)) : [],
      sugerido: true,
    };
  });
}

/**
 * Renovação do mês da conta: o que venceu dos Tijolos do app do mês sai, os ciclos do plano que já começaram entram
 * (no anual, um a cada 30 dias) e, sem plano, os grátis do ciclo de hoje; em UMA transação e sem repetir. O app chama
 * na abertura (js/app.js) e a porta chama antes de gastar.
 * @param {string} [contaId] padrão: a conta ativa
 * @returns {Promise<object[]>} os movimentos gravados agora
 */
export async function creditarCiclosPendentes(contaId = null) {
  const id = contaId || (await sessao.contaAtiva())?.id || null;
  return id ? creditarPendentesDaConta(id) : [];
}

/**
 * Situação da conta ativa.
 * @returns {Promise<{plano: 'nenhum'|'obra'|'inicial'|'maior', periodo: 'mensal'|'anual'|null, desde: string|null, ate: string|null, assinante: boolean}>}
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
 * faltam e, quando o plano venceu, o último dia em que valeu (`venceuEm`). antigo: o plano saiu da venda (Plano Básico
 * ou Plano Construtor): vale até o fim do que foi pago e não se renova.
 * @returns {Promise<{plano: 'nenhum'|'obra'|'inicial'|'maior', nome: string, periodo: 'mensal'|'anual'|null, desde: string|null,
 *   ate: string|null, dias: number|null, venceuEm: string|null, antigo: boolean}>}
 */
export async function situacao() {
  const [conta, tabela] = await Promise.all([sessao.contaAtiva(), tabelaDeTijolos()]);
  return situacaoDoPlano(conta && conta.assinatura, tempo.diaLocal(), tabela);
}

/**
 * O plano da conta ativa está perto do fim? É o que o cartão de aviso da tela inicial mostra, nos sete dias
 * antes do fim (e no último dia).
 * @returns {Promise<{plano: 'obra'|'inicial'|'maior', ate: string, dias: number}|null>} dias: quantos faltam (0 = acaba hoje)
 */
export async function avisoDeFim() {
  const conta = await sessao.contaAtiva();
  return planoPertoDoFim(conta && conta.assinatura, tempo.diaLocal());
}

/**
 * Meios de pagamento de verdade. Nenhum está ligado ainda: a tela mostra os do pedido como "em breve".
 * Devolve na hora (não é promessa), sempre uma cópia.
 * @param {string[]} [doPedido] o `pagamento` do pedido (o pacote de 100 é "só Pix"): só esses meios. Sem a lista, todos.
 * @returns {{id: 'pix'|'cartao', nome: string, disponivel: false, aviso: string}[]}
 */
export function meios(doPedido) {
  const lista = Array.isArray(doPedido) ? MEIOS.filter((m) => doPedido.includes(m.id)) : MEIOS;
  return lista.map((m) => ({ ...m }));
}

/**
 * Meios de pagamento no MODO SERVIDOR: Pix e cartão ligados (o servidor confere de novo pela tabela dele).
 * @param {string[]} [doPedido] o `pagamento` do pedido; sem a lista, todos
 * @returns {{id: 'pix'|'cartao', nome: string, disponivel: true, aviso: ''}[]}
 */
export function meiosDoServidor(doPedido) {
  return meios(doPedido).map((m) => ({ ...m, disponivel: true, aviso: '' }));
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
 * @param {{tipo: 'pacote'|'pacotes'|'plano', item?: string, itens?: {item: string, vezes: number}[], periodo?: 'mensal'|'anual'}} escolha
 *   tipo 'pacote': Tijolos avulsos (item = id de um dos avulsos()); tipo 'pacotes': vários avulsos numa compra só
 *   (itens, como regras.compraQueCobre devolve); tipo 'plano': item = 'obra' (só plano à venda; sem período, vale
 *   'mensal').
 * @returns {Promise<{ok: true, motivo: null, id: string, tipo: 'pacote'|'plano', item: string, periodo: 'mensal'|'anual'|null,
 *   rotulo: string, tijolos: number, preco: number|null, dias: number|null, incluso: string[], sugerido: true,
 *   conta: string, contaNome: string, criadoEm: string, disponivel: boolean, meios: object[]}
 *   | {ok: false, motivo: 'sem-conta'|'item-fora-da-tabela'|'item-desconhecido'}>}
 *   preco: centavos, ou null (a definir); dias: quanto tempo o plano vale a partir da liberação; ciclos: quantos
 *   créditos de Tijolos do app o plano dá (1 no mensal, 12 no anual); disponivel: dá para liberar com a senha nesta
 *   instalação; pagamento: os meios que o pedido aceita (o pacote, como a tabela diz); meios: meios(pagamento).
 *   'item-fora-da-tabela': o item não está (mais) na tabela;
 *   'item-desconhecido': a escolha nem tem a forma de um pedido (tipo ou período que não existe).
 */
export async function pedir(escolha) {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, motivo: 'sem-conta' };
  const tabela = await tabelaDeTijolos();
  if (itemForaDaTabela(escolha, tabela)) return { ok: false, motivo: 'item-fora-da-tabela' };
  const base = montarPedido(escolha, tabela);
  if (!base) return { ok: false, motivo: 'item-desconhecido' };
  const noServidor = await modoServidor();
  return {
    ok: true,
    motivo: null,
    id: dados.novoId(),
    ...base,
    conta: conta.id,
    contaNome: conta.nome || '',
    criadoEm: tempo.agora(),
    // No modo servidor não há liberação por senha: a compra é por Pix ou cartão.
    disponivel: noServidor ? false : await liberacaoDisponivel(),
    meios: noServidor ? meiosDoServidor(base.pagamento) : meios(base.pagamento),
    ...(noServidor ? { servidor: true } : {}),
  };
}

// Liberações em ordem em TODAS as abas do aparelho (navigator.locks): a contagem de senhas erradas é lida e
// gravada por uma aba de cada vez, e quatro abas não conferem vinte senhas antes da espera.
const FILA_DA_LIBERACAO = 'goi-liberacao';

/** Id do movimento de crédito de um pedido (no plano, do ciclo; sem ciclo, o 1). Vem de js/nucleo/tijolos.js. */
export { idDoCredito };

/** O saldo que dá para usar hoje (o mesmo do chip e da porta). */
function saldoUsavel(movimentos) {
  return separarSaldo(movimentos, tempo.diaLocal(), (instante) => tempo.diaLocal(instante)).usavel;
}

function recusa(motivo, espera = 0) {
  return { ok: false, motivo, espera, repetido: false, movimento: null, assinatura: null, comprovante: null };
}

function comprovanteDe(pedido, base, conta, movimento, assinatura, saldo) {
  // Vários pacotes numa compra só: o movimento é o do primeiro pacote; o comprovante mostra a compra inteira.
  const varios = base.tipo === 'pacotes';
  return {
    pedido: pedido.id,
    tipo: base.tipo,
    item: base.item,
    periodo: base.periodo,
    rotulo: base.rotulo,
    tijolos: varios ? base.tijolos : movimento.quantidade,
    preco: varios ? base.preco : (movimento.pedido ? movimento.pedido.preco : base.preco),
    ...(varios ? { itens: base.itens.map((x) => ({ ...x })) } : {}),
    conta: conta.id,
    contaNome: conta.nome || '',
    liberacao: 'senha',
    texto: TEXTO_LIBERADO_POR_SENHA,
    liberadoEm: movimento.criadoEm,
    ate: assinatura ? assinatura.ate : null,
    ciclos: base.ciclos ?? null,
    saldo,
  };
}

// O crédito do pedido (no plano, o do ciclo 1) e, no plano, a assinatura, em UMA transação. Só grava se o movimento
// deste pedido ainda não existe no banco (conferido dentro da mesma transação). Devolve { gravou, linha, assinatura }.
async function gravarPedido(conta, pedidoId, base, liberacao, tabela) {
  if (base.tipo === 'pacotes') return gravarPacotes(conta, pedidoId, base, liberacao, tabela);
  // A conta é lida de novo aqui para a assinatura entrar no documento como ele está agora. Renovar o mesmo plano
  // que ainda vale soma o prazo novo ao fim do atual; outro plano substitui o atual.
  const contaAgora = base.tipo === 'plano' ? ((await dados.ler('contas', conta.id)) || conta) : conta;
  // O crédito (no plano, o do ciclo 1, que vence no fim do ciclo quando o plano não acumula) e a assinatura nova saem
  // de liberacaoDoPedido (js/nucleo/tijolos.js): a MESMA regra que o servidor usa no pagamento confirmado. O id do
  // movimento sai do id do pedido: duas abas (ou dois aparelhos que juntam os dados) liberando o mesmo pedido gravam o
  // MESMO movimento, e a gravação abaixo só acontece se ele ainda não existe.
  const liberado = liberacaoDoPedido({
    pedidoId,
    base,
    conta: { id: conta.id, nome: conta.nome || '' },
    assinaturaAtual: contaAgora.assinatura || null,
    hoje: tempo.diaLocal(),
    agora: tempo.agora(),
    tabela,
    liberacao,
    // Plano que acumula: o ciclo 1 só completa até o teto.
    movimentos: base.tipo === 'plano' ? (await dados.listar('tijolos', { onde: { conta: conta.id } })).filter((m) => !m.removido) : null,
    diaDe: (instante) => tempo.diaLocal(instante),
  });
  if (!liberado) return { gravou: false, linha: null, assinatura: null, invalido: true };
  const { movimento: linha, assinatura } = liberado;
  const resto = base.tipo === 'plano' ? [{ colecao: 'contas', doc: { ...contaAgora, assinatura } }] : [];
  const gravado = await dados.gravarComMarca({ colecao: 'tijolos', doc: linha }, resto, (existente) => !existente || existente.removido === true);
  return { gravou: gravado.gravou, linha, assinatura };
}

// Vários pacotes numa compra só (a compra que cobre o que falta para uma consulta): um crédito de 'compra' por pacote,
// igual ao de comprar cada pacote sozinho (o mesmo `pedido` e o mesmo rótulo no extrato), todos na MESMA transação.
// O primeiro crédito é a marca: só grava se ele ainda não existe (duas abas, ou dois toques, gravam uma vez só).
async function gravarPacotes(conta, pedidoId, base, liberacao, tabela) {
  const partes = partesDoPedido(base, tabela);
  if (!partes.length) return { gravou: false, linha: null, assinatura: null, invalido: true };
  const criadoEm = tempo.agora();
  const linhas = partes.map((parte, i) => {
    const { id, alvo } = creditoDaParte(pedidoId, i + 1);
    return montarMovimento({
      id,
      conta: conta.id,
      obra: null,
      tipo: 'compra',
      acao: null,
      quantidade: parte.tijolos,
      liberacao,
      pedido: { tipo: 'pacote', item: parte.item, preco: parte.preco },
      motivo: parte.rotulo,
      alvo,
      quemNome: conta.nome || '',
      criadoEm,
    });
  });
  const [primeira, ...resto] = linhas;
  const gravado = await dados.gravarComMarca(
    { colecao: 'tijolos', doc: primeira },
    resto.map((doc) => ({ colecao: 'tijolos', doc })),
    (existente) => !existente || existente.removido === true,
  );
  return { gravou: gravado.gravou, linha: primeira, assinatura: null };
}

/**
 * Libera um pedido com a senha de liberação. Com a senha certa: credita os Tijolos do app do pedido e, no plano,
 * grava a assinatura (30 dias no mensal, 365 no anual, a partir de hoje; renovando o mesmo plano que ainda vale, a
 * partir do fim do atual), tudo em UMA transação. No plano, o que entra agora são os Tijolos do app do ciclo 1
 * (alvo 'plano/<id do pedido>/ciclo/1'); no anual, os ciclos 2 a 12 entram a cada 30 dias (creditarCiclosPendentes).
 * Antes de liberar, os ciclos que já começaram e faltavam entram (uma troca de plano não os perde).
 * O movimento do extrato sai com liberacao: 'senha' ("liberado por senha", com a data). Renovar um plano é liberar
 * um pedido novo.
 *
 * Nada é liberado quando: o item do pedido não está (mais) na tabela ('item-fora-da-tabela'; conferido antes da
 * senha: não conta tentativa); a instalação não tem a liberação ('indisponivel'); a senha está errada
 * ('senha-errada'); houve cinco erros seguidos e ainda não passaram 30 segundos ('espere', com `espera` em segundos).
 * Quantos Tijolos do app entram e o valor vêm sempre da tabela, nunca do pedido que a tela devolveu.
 * O mesmo pedido só credita UMA vez: liberar de novo devolve ok: true, repetido: true e o movimento que já existia.
 * Pedido 'pacotes' (vários pacotes numa compra só): uma senha libera todos; entra um crédito de 'compra' por pacote
 * (o primeiro com o id e a chave de sempre, os outros com creditoDaParte), na mesma transação; `movimento` é o do
 * primeiro pacote e o comprovante traz a compra inteira (tijolos e preco somados, `itens`).
 * @param {{id: string, tipo: 'pacote'|'pacotes'|'plano', item?: string, itens?: {item: string, vezes: number}[],
 *   periodo?: 'mensal'|'anual'|null, conta?: string}} pedido o que pedir() devolveu
 * @param {string} senha como foi digitada (o app tira os espaços das pontas e passa para minúsculas)
 * @returns {Promise<{ok: boolean, motivo: null|'senha-errada'|'espere'|'indisponivel'|'sem-conta'|'item-fora-da-tabela'|'item-desconhecido',
 *   espera: number, repetido: boolean, movimento: object|null,
 *   assinatura: {plano: string, periodo: string, desde: string, ate: string}|null,
 *   comprovante: {pedido: string, tipo: string, item: string, periodo: string|null, rotulo: string, tijolos: number,
 *     preco: number|null, conta: string, contaNome: string, liberacao: 'senha', texto: string, liberadoEm: string,
 *     ate: string|null, ciclos: number|null, saldo: number}|null}>}
 */
export function liberarComSenha(pedido, senha) {
  return dados.emOrdemNoAparelho(FILA_DA_LIBERACAO, async () => {
    const conta = await sessao.contaAtiva();
    if (!conta) return recusa('sem-conta');
    if (!pedido || typeof pedido !== 'object' || !dados.idValido(pedido.id) || !dados.idValido(idDoCredito(pedido.id))) return recusa('item-desconhecido');
    // Os Tijolos do app entram na conta de quem pediu, e só ela libera.
    if (pedido.conta && pedido.conta !== conta.id) return recusa('sem-conta');
    const tabela = await tabelaDeTijolos();
    // Item que saiu da tabela (por exemplo, um pacote que não é mais vendido): nada é gravado, nem tentativa de senha.
    if (itemForaDaTabela(pedido, tabela)) return recusa('item-fora-da-tabela');
    const { liberacao } = await lerInstalacao();
    if (!liberacaoValida(liberacao) || !consegueConferir()) return recusa('indisponivel');
    // A liberação por senha fica só no modo sem servidor: no modo servidor, a compra é por Pix ou cartão.
    if (await modoServidor()) return recusa('indisponivel');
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

    const idDoMovimento = idDoCredito(pedido.id);
    const antes = await extrato(conta.id);
    const repetido = (jaLiberado, extratoAgora) => {
      const assinatura = base.tipo === 'plano' ? (conta.assinatura || null) : null;
      return { ok: true, motivo: null, espera: 0, repetido: true, movimento: jaLiberado, assinatura, comprovante: comprovanteDe(pedido, base, conta, jaLiberado, assinatura, saldoUsavel(extratoAgora)) };
    };
    const alvo = base.tipo === 'plano' ? alvoDoCiclo(pedido.id, 1) : `pedido/${pedido.id}`;
    const jaLiberado = antes.find((m) => m && !m.removido && m.alvo === alvo && m.liberacao === 'senha');
    if (jaLiberado) return repetido(jaLiberado, antes);

    // Os ciclos do plano atual que já começaram e faltavam entram antes: trocar de plano encerra os ciclos do que sai.
    if (base.tipo === 'plano') await creditarPendentesDaConta(conta.id);

    const gravado = await gravarPedido(conta, pedido.id, base, 'senha', tabela);
    if (gravado.invalido) return recusa('item-desconhecido');
    if (!gravado.gravou) {
      const depois = await extrato(conta.id);
      const existente = depois.find((m) => m && m.id === idDoMovimento) || (await dados.ler('tijolos', idDoMovimento));
      return repetido(existente, depois);
    }
    const movimento = await dados.ler('tijolos', idDoMovimento);
    const saldo = saldoUsavel(await extrato(conta.id));
    return {
      ok: true, motivo: null, espera: 0, repetido: false, movimento, assinatura: gravado.assinatura, comprovante: comprovanteDe(pedido, base, conta, movimento, gravado.assinatura, saldo),
    };
  });
}

/**
 * Assina um plano SEM senha (simulação para teste e demonstração; a loja de Tijolos do app usa pedir + liberarComSenha).
 * Funciona como a liberação: vale 30 dias (mensal) ou 365 (anual) a partir de hoje, os Tijolos do app do ciclo 1
 * entram junto com a assinatura e, no anual, os outros ciclos entram a cada 30 dias. Assinar de novo o mesmo plano
 * que ainda vale não faz nada.
 * @param {'obra'} plano só plano à venda (plano antigo: 'plano-desconhecido')
 * @param {'mensal'|'anual'} [periodo]
 * @returns {Promise<{ok: boolean, simulado: true, motivo?: 'sem-conta'|'plano-desconhecido'|'ja-tem', movimento?: object}>}
 */
export async function assinar(plano, periodo = 'mensal') {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, simulado: true, motivo: 'sem-conta' };
  const tabela = await tabelaDeTijolos();
  if (!planoAVenda(plano, tabela) || !PERIODOS.includes(periodo)) return { ok: false, simulado: true, motivo: 'plano-desconhecido' };
  if (planoVigente(conta.assinatura, tempo.diaLocal()) === plano) return { ok: false, simulado: true, motivo: 'ja-tem' };
  const base = montarPedido({ tipo: 'plano', item: plano, periodo }, tabela);
  await creditarPendentesDaConta(conta.id);
  const pedidoId = dados.novoId();
  const gravado = await gravarPedido(conta, pedidoId, base, null, tabela);
  return { ok: gravado.gravou, simulado: true, movimento: gravado.gravou ? await dados.ler('tijolos', idDoCredito(pedidoId)) : null };
}

/** Cancela a assinatura (simulado). Os Tijolos do app que a conta já tem continuam com ela. */
export async function cancelar() {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, simulado: true, motivo: 'sem-conta' };
  await dados.alterar('contas', conta.id, { assinatura: { ...SEM_PLANO } });
  return { ok: true, simulado: true };
}

/**
 * Põe Tijolos do app avulsos na conta SEM senha (simulação para teste e demonstração; a loja de Tijolos do app usa
 * pedir + liberarComSenha): entram os Tijolos do app do item escolhido.
 * @param {string} item id de um dos avulsos() (em dados/tijolos.json, lista "pacotes")
 * @returns {Promise<{ok: boolean, simulado: true, movimento?: object|null, motivo?: 'sem-conta'|'item-fora-da-tabela'}>}
 *   'item-fora-da-tabela': o item não está (mais) na lista "pacotes" da tabela; nada entra na conta.
 */
export async function comprarAvulsos(item) {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, simulado: true, motivo: 'sem-conta' };
  const tabela = await tabelaDeTijolos();
  const linha = pacoteDaTabela(item, tabela);
  if (!linha) return { ok: false, simulado: true, motivo: 'item-fora-da-tabela' };
  const pedido = { tipo: 'pacote', item: linha.id };
  const movimento = await creditar(conta.id, creditoDoPedido(pedido, tabela), {
    tipo: 'compra',
    motivo: linha.rotulo || NOMES_DOS_TIPOS.compra,
    pedido: { ...pedido, preco: precoDoPedido(pedido, tabela) },
  });
  return { ok: Boolean(movimento), simulado: true, movimento };
}

// ───────────────────────── modo servidor ─────────────────────────
// Só roda com o endereço do servidor preenchido. Sem servidor, cada função responde { ok: false, motivo:
// 'sem-servidor' } sem fazer pedido nenhum, e o app segue como acima.

// Cópias deste aparelho, fora do backup e do sync: o saldo e o extrato do servidor (para mostrar sem internet) e a
// cobrança em andamento (para voltar a ela depois de fechar o app). Chaves "goi-servidor-tijolos" e
// "goi-servidor-cobranca".
const CHAVE_DA_COPIA = 'servidor-tijolos';
const CHAVE_DA_COBRANCA = 'servidor-cobranca';

/** Como a cobrança aparece na tela. */
export const SITUACOES_NA_TELA = Object.freeze(['aguardando', 'pago', 'nao-deu-certo', 'venceu']);
const PAGAS = Object.freeze(['paga', 'creditada']);
const QUE_NAO_DERAM_CERTO = Object.freeze(['cancelada', 'estornada', 'contestada', 'divergente']);
const SITUACOES_DO_SERVIDOR = Object.freeze(['criando', 'aguardando', 'vencida', ...PAGAS, ...QUE_NAO_DERAM_CERTO]);

/** Erros da compra que a tela conhece (o resto vira 'servidor'). */
const MOTIVOS_DA_COMPRA = Object.freeze([
  'sem-servidor', 'sem-conta', 'sem-internet', 'sem-resposta', 'limite', 'item-desconhecido', 'item-fora-da-tabela', 'meio-nao-aceito',
  'provedor-falhou', 'conta-em-analise', 'nao-encontrado', 'campo-invalido', 'cancelado', 'pagamento-desligado',
]);

// A chave de cada compra (o servidor não cria duas cobranças com a mesma chave): uma por pedido e meio, na memória
// da página. Dois toques em "Pix" mandam a mesma chave; "Gerar outro Pix" sorteia outra.
const chavesDaCompra = new Map();

/** O modo servidor está ligado? (o endereço do servidor do app está preenchido) */
export async function modoServidor() {
  try {
    return await servidor.ligado();
  } catch {
    return false;
  }
}

/**
 * A conta do servidor (id), ou null quando a pessoa ainda não entrou com o número (ou sem servidor).
 * @returns {Promise<string|null>}
 */
/**
 * O servidor vende Tijolos agora? false só quando ele disse que o pagamento está desligado
 * (PROVEDOR_DE_PAGAMENTO=desligado); sem servidor ou sem resposta: true (a compra mesma diz, se for o caso).
 */
export async function comprasNoServidor() {
  try {
    return (await servidor.compras()) !== false;
  } catch {
    return true;
  }
}

export async function contaDoServidor() {
  try {
    const s = await servidor.sessao();
    return s && typeof s.conta === 'string' ? s.conta : null;
  } catch {
    return null;
  }
}

/**
 * Quando a pessoa entrou com o número neste aparelho (ISO), ou null (sem servidor, antes de entrar, ou uma sessão
 * antiga sem a hora). A tela de Tijolos usa para separar o histórico "Antes de entrar".
 * @returns {Promise<string|null>}
 */
export async function quandoEntrou() {
  try {
    const s = await servidor.sessao();
    return s && typeof s.entrouEm === 'string' && Number.isFinite(Date.parse(s.entrouEm)) ? s.entrouEm : null;
  } catch {
    return null;
  }
}

/** Tipos de movimento do aparelho que não aparecem em "Antes de entrar" (os grátis que o próprio aparelho deu). */
export const SO_DO_APARELHO_ANTES = Object.freeze(['gratis', 'boas-vindas', 'vencimento']);

/**
 * Os movimentos do aparelho de antes de entrar com o número (criadoEm antes de `entrouEm`), sem os grátis que o
 * aparelho deu sozinho (SO_DO_APARELHO_ANTES). Sem a hora de entrada, todos esses. Puro.
 * @param {object[]} movimentos o extrato local (permissoes.extrato)
 * @param {string|null} entrouEm
 * @returns {object[]}
 */
export function movimentosDeAntes(movimentos, entrouEm) {
  // Os grátis que este aparelho deu sozinho (do mês, boas-vindas e o vencimento deles) não entram: no modo servidor eles
  // nunca valeram, e o "+50" de antes ao lado dos 50 da conta confundia quanto a pessoa tem.
  const lista = (Array.isArray(movimentos) ? movimentos : []).filter((m) => !(m && SO_DO_APARELHO_ANTES.includes(m.tipo)));
  const limite = typeof entrouEm === 'string' ? Date.parse(entrouEm) : NaN;
  if (!Number.isFinite(limite)) return lista;
  return lista.filter((m) => {
    const em = m && typeof m.criadoEm === 'string' ? Date.parse(m.criadoEm) : NaN;
    return Number.isFinite(em) && em < limite;
  });
}

/**
 * Pede para a pessoa entrar com o número (acesso fácil: só para comprar ou numa ação paga).
 * @param {'comprar'|'acao-paga'} [momento]
 * @param {{direto?: boolean}} [o] direto: a pessoa já tocou em "Entrar com o número" (sem a segunda pergunta)
 * @returns {Promise<boolean>}
 */
export function pedirParaEntrar(momento = 'comprar', o = {}) {
  return servidor.pedirParaEntrar(momento, o);
}

function inteiro(n) {
  return Number.isInteger(n) ? n : 0;
}

function textoOuNulo(t) {
  return typeof t === 'string' && t ? t : null;
}

function objeto(o) {
  return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
}

/** O resumo do servidor (GET /v1/tijolos), só com o que a tela usa e no tipo certo. */
function resumoLido(bruto) {
  const r = objeto(bruto) || {};
  const s = objeto(r.saldo) || {};
  const p = objeto(r.plano) || {};
  const lotes = (Array.isArray(s.lotes) ? s.lotes : []).filter((l) => objeto(l) && Number.isInteger(l.resto))
    .map((l) => ({ id: textoOuNulo(l.id), tipo: textoOuNulo(l.tipo), resto: l.resto, vence: textoOuNulo(l.vence), plano: textoOuNulo(l.plano) }));
  const ciclo = objeto(r.ciclo) && textoOuNulo(r.ciclo.inicio) && textoOuNulo(r.ciclo.fim)
    ? { numero: inteiro(r.ciclo.numero) || null, total: inteiro(r.ciclo.total) || null, inicio: r.ciclo.inicio, fim: r.ciclo.fim } : null;
  const uso = {};
  for (const [acao, n] of Object.entries(objeto(r.usoNoCiclo) || {})) if (Number.isInteger(n)) uso[acao] = n;
  return {
    saldo: {
      total: inteiro(s.total), usavel: inteiro(s.usavel), doMes: inteiro(s.doMes), comprados: inteiro(s.comprados), aVencer: inteiro(s.aVencer), lotes,
    },
    plano: {
      plano: textoOuNulo(p.plano) || 'nenhum',
      nome: textoOuNulo(p.nome),
      periodo: PERIODOS.includes(p.periodo) ? p.periodo : null,
      desde: textoOuNulo(p.desde),
      ate: textoOuNulo(p.ate),
      situacao: textoOuNulo(p.situacao) || 'nenhum',
    },
    ciclo,
    renovaEm: textoOuNulo(r.renovaEm),
    usoNoCiclo: uso,
    atualizadoEm: textoOuNulo(r.atualizadoEm),
  };
}

/** O extrato do servidor ({ movimentos, mais }): só movimentos com id e quantidade inteira. */
function extratoLido(bruto) {
  const r = objeto(bruto) || {};
  const movimentos = (Array.isArray(r.movimentos) ? r.movimentos : []).filter((m) => objeto(m) && typeof m.id === 'string' && Number.isInteger(m.quantidade));
  return { movimentos, mais: r.mais === true };
}

function copiaDa(conta) {
  const c = dados.local.ler(CHAVE_DA_COPIA);
  return c && typeof c === 'object' && c.conta === conta && c.resumo && c.extrato ? c : null;
}

/** A cópia guardada neste aparelho, no formato de tijolosDoServidor (daCopia: true). */
function respostaDaCopia(conta, copia, o = {}) {
  return {
    ok: true,
    motivo: null,
    conta,
    resumo: resumoLido(copia.resumo),
    extrato: extratoLido(copia.extrato),
    atualizadoEm: copia.guardadoEm,
    semInternet: o.semInternet === true,
    semResposta: o.semResposta === true,
    atualizando: o.atualizando === true,
    daCopia: true,
  };
}

/**
 * Saldo, plano e a primeira página do extrato da conta no servidor (GET /v1/tijolos e GET /v1/tijolos/extrato, ao
 * mesmo tempo e com prazo: nenhum dos dois espera mais que TEMPOS_DO_SERVIDOR.chamadaMs). Cada resposta fica guardada
 * no aparelho; sem internet ou sem resposta no prazo, volta a cópia (semInternet ou semResposta: true, com a hora em
 * que foi guardada). Antes de entrar com o número: motivo 'sem-conta' (a tela pede para entrar).
 * @returns {Promise<{ok: true, motivo: null, conta: string, resumo: object, extrato: {movimentos: object[], mais: boolean},
 *   atualizadoEm: string, semInternet: boolean, semResposta: boolean, daCopia: boolean}
 *   | {ok: false, motivo: 'sem-servidor'|'sem-conta'|'sem-internet'|'sem-resposta'|'servidor'}>}
 */
export async function tijolosDoServidor() {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor' };
  const conta = await contaDoServidor();
  if (!conta) return { ok: false, motivo: 'sem-conta' };
  const [r, e] = await Promise.all([servidor.pedir('GET', '/v1/tijolos'), servidor.pedir('GET', '/v1/tijolos/extrato')]);
  if (r.ok && e.ok) {
    const copia = { conta, resumo: resumoLido(r.corpo), extrato: extratoLido(e.corpo), guardadoEm: tempo.agora() };
    dados.local.gravar(CHAVE_DA_COPIA, copia);
    return { ok: true, motivo: null, conta, resumo: copia.resumo, extrato: copia.extrato, atualizadoEm: copia.guardadoEm, semInternet: false, semResposta: false, daCopia: false };
  }
  const falhou = r.ok ? e : r;
  if (falhou.erro === 'sem-conta') return { ok: false, motivo: 'sem-conta' };
  const copia = copiaDa(conta);
  if (copia) return respostaDaCopia(conta, copia, { semInternet: falhou.semInternet === true, semResposta: falhou.semResposta === true });
  if (falhou.semInternet) return { ok: false, motivo: 'sem-internet' };
  return { ok: false, motivo: falhou.semResposta ? 'sem-resposta' : 'servidor' };
}

/**
 * O saldo guardado neste aparelho (a última resposta do servidor), sem pedir nada: para a tela aparecer na hora
 * enquanto o servidor responde (atualizando: true). Sem cópia: motivo 'atualizando'.
 * @returns {Promise<object>} o formato de tijolosDoServidor, ou { ok: false, motivo: 'sem-servidor'|'sem-conta'|'atualizando' }
 */
export async function tijolosGuardados() {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor' };
  const conta = await contaDoServidor();
  if (!conta) return { ok: false, motivo: 'sem-conta' };
  const copia = copiaDa(conta);
  return copia ? respostaDaCopia(conta, copia, { atualizando: true }) : { ok: false, motivo: 'atualizando' };
}

/** Os tempos do modo servidor (TEMPOS_DO_SERVIDOR de js/servicos/ia.js, ou os dos testes). A tela não tem número. */
export function temposDoServidor() {
  return servidor.tempos;
}

/**
 * O pagamento do servidor é de demonstração? (GET /v1/status, simulacao.pagamento). Sem servidor: true (o pedido é
 * liberado pela senha: simulação, como hoje). Sem resposta: true (o selo só sai quando o servidor diz que é de verdade).
 * @returns {Promise<boolean>}
 */
export async function pagamentoSimulado() {
  if (!(await modoServidor())) return true;
  try {
    const s = await servidor.simulacao();
    return !(s && s.pagamento === false);
  } catch {
    return true;
  }
}

/**
 * Mais uma página do extrato do servidor (os movimentos mais velhos que `antes`).
 * @param {{antes?: string}} [o] antes: o id do último movimento já mostrado
 * @returns {Promise<{ok: boolean, motivo: string|null, movimentos: object[], mais: boolean}>}
 */
export async function extratoDoServidor(o = {}) {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor', movimentos: [], mais: false };
  const antes = typeof o.antes === 'string' && /^[\w:/-]+$/.test(o.antes) ? `?antes=${encodeURIComponent(o.antes)}` : '';
  const r = await servidor.pedir('GET', `/v1/tijolos/extrato${antes}`);
  if (!r.ok) return { ok: false, motivo: r.semInternet ? 'sem-internet' : (r.erro === 'sem-conta' ? 'sem-conta' : 'servidor'), movimentos: [], mais: false };
  return { ok: true, motivo: null, ...extratoLido(r.corpo) };
}

/**
 * A situação do plano do servidor no formato da tela (o mesmo de situacao()): nome, período, até quando vale, quantos
 * dias faltam e, quando venceu, o último dia em que valeu.
 * @param {object} resumo o resumo de tijolosDoServidor()
 * @param {object} tabela dados/tijolos.json
 * @param {string} [hoje]
 */
export function situacaoDoServidor(resumo, tabela, hoje = tempo.diaLocal()) {
  const p = resumo && resumo.plano ? resumo.plano : { plano: 'nenhum' };
  if (p.plano && p.plano !== 'nenhum') return situacaoDoPlano({ plano: p.plano, periodo: p.periodo, desde: p.desde, ate: p.ate }, hoje, tabela);
  // Plano que venceu: o servidor não diz qual era, só até quando valeu ("O seu plano valeu até ...").
  if (p.situacao === 'vencido' && p.ate) return situacaoDoPlano({ plano: 'obra', ate: p.ate }, hoje, tabela);
  return situacaoDoPlano(null, hoje, tabela);
}

/** A escolha que vai para o servidor: só tipo, item e período (valor e Tijolos do app vêm da tabela do servidor). */
function escolhaDoPedido(pedido) {
  if (!objeto(pedido) || typeof pedido.item !== 'string' || !pedido.item) return null;
  if (pedido.tipo === 'pacote') return { tipo: 'pacote', item: pedido.item };
  if (pedido.tipo === 'plano') return { tipo: 'plano', item: pedido.item, periodo: PERIODOS.includes(pedido.periodo) ? pedido.periodo : PERIODOS[0] };
  return null;
}

/** A cobrança como a tela usa (só os campos conhecidos, no tipo certo; endereço do cartão só https). */
function cobrancaLida(bruta) {
  const c = objeto(bruta);
  if (!c || typeof c.id !== 'string' || !/^[\w-]+$/.test(c.id) || !SITUACOES_DO_SERVIDOR.includes(c.situacao)) return null;
  const saida = {
    id: c.id,
    tipo: c.tipo === 'plano' ? 'plano' : 'pacote',
    item: textoOuNulo(c.item),
    periodo: PERIODOS.includes(c.periodo) ? c.periodo : null,
    meio: MEIOS.some((m) => m.id === c.meio) ? c.meio : null,
    valor: Number.isInteger(c.valor) ? c.valor : null,
    situacao: c.situacao,
    validoAte: textoOuNulo(c.validoAte),
    criadaEm: textoOuNulo(c.criadaEm),
    pagaEm: textoOuNulo(c.pagaEm),
    pix: null,
    cartao: null,
    tijolos: Number.isInteger(c.tijolos) ? c.tijolos : null,
  };
  const pix = objeto(c.pix);
  if (pix && typeof pix.copiaECola === 'string') {
    const copiaECola = pix.copiaECola.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    const imagem = typeof pix.imagemPng === 'string' && /^[A-Za-z\d+/]+=*$/.test(pix.imagemPng) ? pix.imagemPng : null;
    if (copiaECola) saida.pix = { copiaECola, imagemPng: imagem };
  }
  const cartao = objeto(c.cartao);
  const endereco = cartao ? linkSeguro(cartao.endereco) : null;
  if (endereco) saida.cartao = { endereco };
  return saida;
}

/**
 * Como a cobrança aparece na tela: 'aguardando' (esperando o pagamento), 'pago' (o provedor confirmou), 'venceu' (o
 * prazo do Pix ou da página do cartão passou) ou 'nao-deu-certo' (cancelada, estornada, contestada ou com valor
 * diferente). Pura.
 * @param {{situacao: string, validoAte?: string|null}} cobranca
 * @param {number} [agoraMs]
 * @returns {'aguardando'|'pago'|'nao-deu-certo'|'venceu'}
 */
export function situacaoNaTela(cobranca, agoraMs = tempo.milissegundos()) {
  const s = cobranca && cobranca.situacao;
  if (PAGAS.includes(s)) return 'pago';
  if (s === 'vencida') return 'venceu';
  if (QUE_NAO_DERAM_CERTO.includes(s)) return 'nao-deu-certo';
  const vale = cobranca && typeof cobranca.validoAte === 'string' ? Date.parse(cobranca.validoAte) : NaN;
  if (Number.isFinite(vale) && Number.isFinite(agoraMs) && agoraMs > vale) return 'venceu';
  return 'aguardando';
}

function falhaDaCompra(r) {
  let motivo = 'servidor';
  if (r.semInternet) motivo = 'sem-internet';
  else if (r.semResposta) motivo = 'sem-resposta';
  else if (MOTIVOS_DA_COMPRA.includes(r.erro)) motivo = r.erro;
  const esperar = r.corpo && Number.isInteger(r.corpo.esperar) ? r.corpo.esperar : null;
  return { ok: false, motivo, esperar };
}

function guardarCobranca(conta, cobranca, pedido) {
  const atual = dados.local.ler(CHAVE_DA_COBRANCA);
  const mesmo = atual && atual.conta === conta && atual.cobranca && atual.cobranca.id === cobranca.id;
  dados.local.gravar(CHAVE_DA_COBRANCA, { conta, cobranca, pedido: pedido || (mesmo ? atual.pedido : null) });
}

/**
 * Cria a cobrança de um pedido no servidor (POST /v1/pagamentos/cobrancas), por Pix ou cartão. Vai só a escolha (tipo,
 * item, período), o meio e a chave desta compra: valor e Tijolos do app vêm da tabela do servidor. Tocar duas vezes
 * manda a mesma chave (uma cobrança só); a chave já usada com outra escolha ("chave-reusada") sorteia outra.
 * A cobrança fica guardada no aparelho até ser paga, vencer ou não dar certo.
 * @param {{id: string, tipo: 'pacote'|'plano', item: string, periodo?: string, rotulo?: string}} pedido o de pedir()
 * @param {'pix'|'cartao'} meio
 * @param {{nova?: boolean}} [o] nova: outra cobrança (outra chave), para "Gerar outro Pix"
 * @returns {Promise<{ok: true, motivo: null, cobranca: object, situacao: string}
 *   | {ok: false, motivo: string, esperar: number|null}>} esperar: segundos, no motivo 'limite'
 */
export async function criarCobranca(pedido, meio, o = {}) {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor', esperar: null };
  const conta = await contaDoServidor();
  if (!conta) return { ok: false, motivo: 'sem-conta', esperar: null };
  const escolha = escolhaDoPedido(pedido);
  if (!escolha || !dados.idValido(pedido.id)) return { ok: false, motivo: 'item-desconhecido', esperar: null };
  if (!MEIOS.some((m) => m.id === meio)) return { ok: false, motivo: 'meio-nao-aceito', esperar: null };
  const lugar = `${conta}:${pedido.id}:${meio}`;
  if (o.nova === true) chavesDaCompra.set(lugar, `${dados.novoId()}-${meio}`);
  else if (!chavesDaCompra.has(lugar)) chavesDaCompra.set(lugar, `${pedido.id}-${meio}`);
  const pedirCobranca = () => servidor.pedir('POST', '/v1/pagamentos/cobrancas', { corpo: { ...escolha, meio, chave: chavesDaCompra.get(lugar) } });
  let r = await pedirCobranca();
  if (!r.ok && r.erro === 'chave-reusada') {
    chavesDaCompra.set(lugar, `${dados.novoId()}-${meio}`);
    r = await pedirCobranca();
  }
  if (!r.ok) return falhaDaCompra(r);
  const cobranca = cobrancaLida(r.corpo && r.corpo.cobranca);
  if (!cobranca) return { ok: false, motivo: 'servidor', esperar: null };
  guardarCobranca(conta, cobranca, {
    id: pedido.id, ...escolha, rotulo: typeof pedido.rotulo === 'string' ? pedido.rotulo : '', tijolos: inteiro(pedido.tijolos), ciclos: Number.isInteger(pedido.ciclos) ? pedido.ciclos : null,
  });
  return { ok: true, motivo: null, cobranca, situacao: situacaoNaTela(cobranca) };
}

/**
 * A situação de uma cobrança (GET /v1/pagamentos/cobrancas/:id). conferir: pede ao servidor para perguntar de novo
 * ao provedor (é o "Já paguei"; o servidor limita quantas vezes por hora).
 * @param {string} id
 * @param {{conferir?: boolean, tempoMaximo?: number, sinal?: AbortSignal}} [o] tempoMaximo: o prazo desta consulta
 *   (padrão TEMPOS_DO_SERVIDOR.chamadaMs); sinal: para a consulta (a pessoa saiu da tela)
 * @returns {Promise<{ok: true, motivo: null, cobranca: object, situacao: string} | {ok: false, motivo: string, esperar: number|null}>}
 */
export async function consultarCobranca(id, o = {}) {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor', esperar: null };
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) return { ok: false, motivo: 'nao-encontrado', esperar: null };
  const r = await servidor.pedir('GET', `/v1/pagamentos/cobrancas/${encodeURIComponent(id)}${o.conferir === true ? '?conferir=1' : ''}`, { tempoMaximo: o.tempoMaximo, sinal: o.sinal });
  if (!r.ok) return falhaDaCompra(r);
  const cobranca = cobrancaLida(r.corpo && r.corpo.cobranca);
  if (!cobranca) return { ok: false, motivo: 'servidor', esperar: null };
  const conta = await contaDoServidor();
  const guardada = dados.local.ler(CHAVE_DA_COBRANCA);
  if (conta && guardada && guardada.conta === conta && guardada.cobranca && guardada.cobranca.id === cobranca.id) guardarCobranca(conta, cobranca, null);
  return { ok: true, motivo: null, cobranca, situacao: situacaoNaTela(cobranca) };
}

/**
 * A cobrança guardada neste aparelho para a conta que entrou (a última criada), com a situação na tela.
 * @returns {Promise<{cobranca: object, pedido: object|null, situacao: string}|null>}
 */
export async function cobrancaEmAndamento() {
  const conta = await contaDoServidor();
  if (!conta) return null;
  const g = dados.local.ler(CHAVE_DA_COBRANCA);
  if (!g || g.conta !== conta) return null;
  const cobranca = cobrancaLida(g.cobranca);
  if (!cobranca) return null;
  return { cobranca, pedido: objeto(g.pedido), situacao: situacaoNaTela(cobranca) };
}

/** Esquece a cobrança guardada (depois que a pessoa viu o resultado). */
export function esquecerCobranca() {
  dados.local.apagar(CHAVE_DA_COBRANCA);
}

/**
 * Acompanha a cobrança enquanto a tela de pagamento está aberta: pergunta a situação de tanto em tanto tempo
 * (TEMPOS_DO_SERVIDOR.consultaMs, por até TEMPOS_DO_SERVIDOR.maximoMs), e também quando a página volta a ficar visível
 * ou a internet volta. Para sozinho quando a situação na tela deixa de ser "aguardando", quando o sinal é abortado
 * (a pessoa saiu da tela) ou no tempo máximo. aoMudar recebe o que consultarCobranca devolveu, só quando muda.
 * Cada consulta tem prazo (dois intervalos, de TEMPOS_DO_SERVIDOR.consultaMinimaMs a chamadaMs): uma consulta sem resposta não
 * segura as próximas. Parar corta a consulta que estiver no ar.
 * @param {string} id
 * @param {{aoMudar?: Function, sinal?: AbortSignal, intervaloMs?: number}} [o] intervaloMs: só para os testes
 * @returns {{parar: () => void}}
 */
export function acompanharCobranca(id, o = {}) {
  const { consultaMs, consultaMinimaMs, maximoMs, chamadaMs } = servidor.tempos;
  const intervalo = Number.isFinite(o.intervaloMs) && o.intervaloMs > 0 ? o.intervaloMs : consultaMs;
  const prazo = Math.min(chamadaMs, Math.max(consultaMinimaMs, intervalo + intervalo));
  const corte = typeof AbortController === 'function' ? new AbortController() : null;
  // O tempo da espera conta pelo relógio da página (não é data nem hora: o relógio do app pode estar parado).
  const decorrido = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : tempo.milissegundos());
  const comeco = decorrido();
  const aoMudar = typeof o.aoMudar === 'function' ? o.aoMudar : () => {};
  let parado = false;
  let relogio = null;
  let ultima = null;
  let olhando = false;

  function parar() {
    if (parado) return;
    parado = true;
    if (relogio) clearTimeout(relogio);
    if (corte) corte.abort();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', aoVoltar);
    if (typeof window !== 'undefined') window.removeEventListener('online', aoVoltar);
    if (o.sinal) o.sinal.removeEventListener('abort', parar);
  }

  async function olhar() {
    if (parado || olhando) return;
    olhando = true;
    try {
      const r = await consultarCobranca(id, { tempoMaximo: prazo, sinal: corte ? corte.signal : undefined });
      if (parado) return;
      const marca = r.ok ? `${r.situacao}|${r.cobranca.situacao}` : `falha|${r.motivo}`;
      if (marca !== ultima) {
        ultima = marca;
        try {
          aoMudar(r);
        } catch { /* a tela cuida do que mostra */ }
      }
      if ((r.ok && r.situacao !== 'aguardando') || r.motivo === 'sem-conta' || r.motivo === 'nao-encontrado') parar();
    } finally {
      olhando = false;
    }
  }

  function proxima() {
    if (parado) return;
    if (decorrido() - comeco >= maximoMs) {
      parar();
      return;
    }
    relogio = setTimeout(async () => {
      await olhar();
      proxima();
    }, intervalo);
  }

  function aoVoltar() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    olhar();
  }

  if (o.sinal && o.sinal.aborted) parar();
  else {
    if (o.sinal) o.sinal.addEventListener('abort', parar, { once: true });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', aoVoltar);
    if (typeof window !== 'undefined') window.addEventListener('online', aoVoltar);
    proxima();
  }
  return { parar };
}

/**
 * Cancelar o plano no modo servidor: não há cobrança automática, então não há o que cancelar. Cada período é uma
 * cobrança, o plano vale até o fim do que foi pago e não se renova sozinho. Devolver o dinheiro passa pelo suporte.
 * Sem servidor, segue como hoje (cancelar(), simulado).
 * @returns {Promise<{ok: true, motivo: null, renovaSozinho: false, ate: string|null}
 *   | {ok: false, motivo: 'sem-plano'|'sem-conta'|'sem-internet'|'servidor'}>}
 */
export async function cancelarPlano() {
  if (!(await modoServidor())) return cancelar();
  const t = await tijolosDoServidor();
  if (!t.ok) return { ok: false, motivo: t.motivo };
  const p = t.resumo.plano;
  if (!p || p.plano === 'nenhum') return { ok: false, motivo: 'sem-plano' };
  return { ok: true, motivo: null, renovaSozinho: false, ate: p.ate };
}

/**
 * Gasta Tijolos do app no servidor (POST /v1/tijolos/gastar), com o mesmo `alvo` de hoje (o mesmo alvo não gasta
 * duas vezes). Para a porta (js/permissoes.js) usar no modo servidor.
 * @param {{acao: string, obra?: string|null, alvo: string, motivo?: string, custoAceito?: number}} o
 * @returns {Promise<{ok: true, motivo: null, custo: number, saldo: number|null, movimento: object|null, repetido: boolean}
 *   | {ok: false, motivo: string, custo: number|null, detalhe: object|null}>} motivo: o código da API ('tijolos',
 *   'primeira-compra', 'papel', 'custo-mudou', 'obra-fechada'...), 'sem-conta', 'sem-internet' ou 'sem-servidor'
 */
export async function gastarNoServidor(o = {}) {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor', custo: null, detalhe: null };
  const corpo = { acao: String(o.acao || ''), alvo: String(o.alvo || '') };
  if (typeof o.obra === 'string' && o.obra) corpo.obra = o.obra;
  if (typeof o.motivo === 'string' && o.motivo) corpo.motivo = o.motivo;
  if (Number.isInteger(o.custoAceito)) corpo.custoAceito = o.custoAceito;
  const r = await servidor.pedir('POST', '/v1/tijolos/gastar', { corpo });
  if (!r.ok) {
    const detalhe = objeto(r.corpo);
    return { ok: false, motivo: r.semInternet ? 'sem-internet' : (r.erro || 'servidor'), custo: detalhe && Number.isInteger(detalhe.custo) ? detalhe.custo : null, detalhe };
  }
  const c = objeto(r.corpo) || {};
  return { ok: true, motivo: null, custo: inteiro(c.custo), saldo: Number.isInteger(c.saldo) ? c.saldo : null, movimento: objeto(c.movimento), repetido: c.repetido === true };
}

/**
 * Devolve um gasto do servidor cuja ação não foi gravada (POST /v1/tijolos/estornar, razão 'nao-gravou').
 * @param {string} movimento id do movimento do gasto
 * @param {string} [motivo]
 * @returns {Promise<{ok: boolean, motivo: string|null, repetido: boolean}>}
 */
export async function estornarNoServidor(movimento, motivo = '') {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor', repetido: false };
  const corpo = { movimento: String(movimento || ''), razao: 'nao-gravou' };
  if (typeof motivo === 'string' && motivo) corpo.motivo = motivo;
  const r = await servidor.pedir('POST', '/v1/tijolos/estornar', { corpo });
  if (!r.ok) return { ok: false, motivo: r.semInternet ? 'sem-internet' : (r.erro || 'servidor'), repetido: false };
  return { ok: true, motivo: null, repetido: Boolean(r.corpo && r.corpo.repetido === true) };
}

/**
 * Pede ao servidor a devolução das cotações pelo app que ficaram sem resposta nesta obra
 * (POST /v1/tijolos/devolver-cotacoes). Quem confere tudo é o servidor: 24 horas pelo relógio dele, nenhuma proposta
 * nos registros sincronizados, até 2 por ciclo do titular; os Tijolos do app voltam para o titular. Sem servidor ou
 * sem a conta da nuvem, não pede nada.
 * @param {string} obra id da obra
 * @returns {Promise<{ok: boolean, motivo: string|null, devolvidas: Array<{cotacao: string, quantidade: number}>}>}
 *   quantidade: os Tijolos do app que voltaram (0 quando o que seria devolvido já tinha vencido, ou para o convidado,
 *   que não vê os números do titular)
 */
export async function devolverCotacoesNoServidor(obra) {
  if (!(await modoServidor())) return { ok: false, motivo: 'sem-servidor', devolvidas: [] };
  if (!(await contaDoServidor())) return { ok: false, motivo: 'sem-conta', devolvidas: [] };
  if (typeof obra !== 'string' || !obra) return { ok: false, motivo: 'campo-invalido', devolvidas: [] };
  const r = await servidor.pedir('POST', '/v1/tijolos/devolver-cotacoes', { corpo: { obra } });
  if (!r.ok) return { ok: false, motivo: r.semInternet ? 'sem-internet' : (r.erro || 'servidor'), devolvidas: [] };
  const lista = r.corpo && Array.isArray(r.corpo.devolvidas) ? r.corpo.devolvidas : [];
  const devolvidas = lista
    .filter((d) => d && typeof d === 'object' && typeof d.cotacao === 'string' && dados.idValido(d.cotacao))
    .map((d) => ({ cotacao: d.cotacao, quantidade: d.movimento && Number.isInteger(d.movimento.quantidade) && d.movimento.quantidade > 0 ? d.movimento.quantidade : 0 }));
  return { ok: true, motivo: null, devolvidas };
}

/** Textos da leitura por IA no modo servidor. */
const TEXTOS_DA_LEITURA = Object.freeze({
  semConta: 'Para usar a leitura pela IA, entre com o seu número. Assim os Tijolos do app ficam na sua conta.',
});

/** Um alvo novo para o gasto da leitura (a mesma leitura não é cobrada duas vezes no servidor). */
function alvoDaLeitura() {
  return `leitura/${dados.novoId()}`;
}

/** A folha de trava com o que o servidor disse (402 tijolos | primeira-compra), montada pelas regras do app. */
function folhaDoServidor(trava) {
  const t = trava && typeof trava === 'object' ? trava : {};
  const convidado = t.titulo === TITULO_DO_CONVIDADO;
  if (t.motivo === 'primeira-compra') return folhaDaPrimeiraCompra({ convidado });
  return folhaDeTrava({ falta: Number.isInteger(t.falta) ? t.falta : 0, limite: t.limite === true, convidado });
}

/**
 * A porta da leitura por IA (foto da nota ou da lista) no MODO SERVIDOR: o saldo que vale é o da conta no servidor.
 * Para js/permissoes.js (lerComIA) chamar primeiro: sem servidor devolve null e a porta segue como hoje.
 * Nunca toca no saldo nem no extrato deste aparelho:
 * 1. sem conta, a leitura que iria para uma IA pede para entrar (ação paga pede conta: o saldo é o do servidor, e
 *    reinstalar o app não dá Tijolos do app de graça). Sem IA nenhuma (só as regras do app), segue sem cobrar;
 * 2. chama `ler()` (js/servicos/ia.js). A IA do servidor confere o saldo e cobra lá (gasta antes, devolve se a leitura
 *    falhar; a resposta vem com cobradoNoServidor). Sem Tijolos do app no servidor, a folha de trava abre;
 * 3. leitura feita por outra IA (o Claude, com a IA do servidor desligada) é cobrada no servidor depois de responder
 *    (POST /v1/tijolos/gastar), como a porta de hoje: se o servidor recusar, a leitura fica com a pessoa;
 * 4. leitura simulada, falha ou "não deu para ler": nada é cobrado.
 * @param {{obra?: string, motivo?: string}} onde
 * @param {() => Promise<object>} ler a chamada da IA (ia.lerNota, ia.lerListaDaFoto)
 * @param {{mostrar?: boolean}} [opcoes] mostrar: false não abre folha nem aviso
 * @returns {Promise<null|{ok: boolean, motivo: string|null, texto: string, resposta: object|null, gasto: object|null,
 *   avisado: boolean}>} o mesmo formato de permissoes.lerComIA; gasto: { noServidor: true, custo, saldo } quando o
 *   servidor cobrou
 */
export async function lerComIANoServidor(onde = {}, ler, opcoes = {}) {
  if (!(await modoServidor())) return null;
  const mostrar = opcoes.mostrar !== false && typeof document !== 'undefined';
  if (!(await contaDoServidor())) {
    let ligada = false;
    try {
      ligada = Boolean((await estadoDaIA()).ligada);
    } catch {
      ligada = false;
    }
    if (ligada) {
      await pedirParaEntrar('acao-paga');
      if (!(await contaDoServidor())) {
        return { ok: false, motivo: 'sem-conta', texto: TEXTOS_DA_LEITURA.semConta, resposta: null, gasto: null, avisado: false };
      }
    }
  }
  const resposta = typeof ler === 'function' ? await ler() : null;
  if (resposta && resposta.semTijolos === true) {
    // O servidor não cobrou (sem saldo, ou antes da primeira compra): a folha de trava, como na porta de hoje.
    if (mostrar) abrirFolhaDeTrava(folhaDoServidor(resposta.trava));
    return { ok: false, motivo: 'tijolos', texto: resposta.aviso || '', resposta, gasto: null, avisado: mostrar };
  }
  if (resposta && resposta.cobradoNoServidor === true) {
    // A IA do servidor já cobrou lá (também a de demonstração, que o servidor marca como simulado): nada no aparelho.
    const t = resposta.tijolos && typeof resposta.tijolos === 'object' ? resposta.tijolos : {};
    const gasto = { ok: true, noServidor: true, custo: Number.isInteger(t.custo) ? t.custo : null, saldo: Number.isInteger(t.saldo) ? t.saldo : null };
    return { ok: true, motivo: null, texto: '', resposta, gasto, avisado: false };
  }
  if (!resposta || resposta.ok !== true || resposta.simulado === true) {
    return { ok: true, motivo: null, texto: '', resposta, gasto: null, avisado: false };
  }
  // Lida por outra IA: cobra no servidor (nunca no aparelho). Sem saldo lá, a leitura fica com a pessoa do mesmo jeito.
  const g = await gastarNoServidor({ acao: 'leituraIA', obra: onde.obra || null, alvo: alvoDaLeitura(), motivo: onde.motivo });
  const gasto = g.ok ? { ok: true, noServidor: true, custo: g.custo, saldo: g.saldo } : null;
  return { ok: true, motivo: null, texto: '', resposta, gasto, avisado: false };
}

// ───────────────────────── repescagem (oferta de volta) ─────────────────────────
// Modo servidor: quem usou o app e parou pode ter uma oferta de Tijolos do app esperando (servidor/modulos/
// repescagem.mjs). Os Tijolos só entram quando a pessoa toca em "Pegar" (POST aceitar). Sem servidor, nada.

/**
 * A oferta de volta da conta, se houver. Nunca falha (sem servidor, sem conta ou sem internet: oferta null).
 * @returns {Promise<{oferta: null|{id: string, bonus: number, diasParaUsar: number, ate: string, texto: string}}>}
 */
export async function ofertaDeVolta() {
  try {
    if (!(await modoServidor()) || !(await contaDoServidor()) || !(await servidor.repescagem())) return { oferta: null };
    const r = await servidor.pedir('GET', '/v1/repescagem');
    const o = r.ok && r.corpo && r.corpo.oferta;
    if (!o || typeof o.id !== 'string' || !Number.isInteger(o.bonus)) return { oferta: null };
    return { oferta: { id: o.id, bonus: o.bonus, diasParaUsar: o.diasParaUsar, ate: o.ate, texto: String(o.texto || '') } };
  } catch {
    return { oferta: null };
  }
}

/**
 * Pega a oferta de volta: os Tijolos do app entram na conta (o servidor diz até quando valem).
 * @returns {Promise<{ok: boolean, texto: string}>}
 */
export async function pegarOfertaDeVolta(id) {
  const r = await servidor.pedir('POST', '/v1/repescagem/aceitar', { corpo: { id } });
  if (r.ok && r.corpo) {
    await tijolosDoServidor();
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('goi-tijolos-do-servidor'));
    return { ok: true, texto: String(r.corpo.texto || 'Pronto: os Tijolos do app entraram na sua conta.') };
  }
  if (r.erro === 'oferta-vencida') return { ok: false, texto: 'Esta oferta já venceu.' };
  return { ok: false, texto: r.semInternet ? 'Sem internet agora. Tente de novo quando a conexão voltar.' : 'Não deu para pegar agora. Tente de novo daqui a pouco.' };
}
