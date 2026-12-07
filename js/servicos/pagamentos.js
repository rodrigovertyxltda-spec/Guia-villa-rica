// Serviço Pagamentos: assinatura e Tijolos do app avulsos.
// NESTA ENTREGA NÃO HÁ COBRANÇA: o app não movimenta dinheiro. O pagamento de verdade (Pix e cartão) ainda não
// está ligado; enquanto isso, o pedido é liberado pela senha de liberação (pedir → liberarComSenha).
// A senha só destrava; ninguém é cobrado. É uma conferência feita no aparelho: serve para ter o fluxo, não é
// proteção de verdade.
// Preços sugeridos em reais, Tijolos do app, limites e condições vêm de dados/tijolos.json. Este arquivo não tem
// número nenhum.
// Plano: os Tijolos do app entram por ciclo de 30 dias. O ciclo 1 entra na liberação, junto com a assinatura;
// os outros (no anual) entram com creditarCiclosPendentes, na abertura do app e antes de gastar.
// Plano Obra (decisão do dono, 06/12/2026): o único à venda; os Tijolos do app dele não acumulam (cada crédito vale
// até o fim do seu ciclo, `vence`). Os planos antigos (Plano Básico e Plano Construtor) continuam para quem já tem,
// até o fim do que pagou, mas não se assinam nem se renovam.
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import { creditar, extrato, tabelaDeTijolos, creditarCiclosPendentes as creditarPendentesDaConta } from '../permissoes.js';
import {
  tijolosDoPlano, plantasDoPlano, planoVigente, planoAVenda, pacoteDaTabela, creditoDoPedido, precoDoPedido, PERIODOS,
  montarPedido, assinaturaDoPedido, inicioDoPedido, planoPertoDoFim, situacaoDoPlano, movimento as montarMovimento, separarSaldo,
  TEXTO_LIBERADO_POR_SENHA, idDoCredito, alvoDoCiclo, itemForaDaTabela, motivoDoCreditoDoPlano, NOMES_DOS_TIPOS, tijolosVencem,
  fimDoCicloDoPedido, partesDoPedido, creditoDaParte, nomeDoPacote,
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
 * Planos à venda, como estão em dados/tijolos.json (lista "planos"; os planos antigos não entram).
 * @returns {Promise<{id: string, nome: string, tijolosPorMes: number, tijolosVencem: boolean, plantas3d: number,
 *   preco: number|null, precoAnual: number|null, textoAnual: string, logoNoRelatorio: boolean, incluso: string[],
 *   limites: Record<string, number>, sugerido: true}[]>} preco (por mês) e precoAnual em centavos; null: a definir;
 *   tijolosPorMes: Tijolos do app a cada ciclo de 30 dias (no lugar dos grátis do mês); tijolosVencem: eles não
 *   acumulam (o que sobra vence no fim do ciclo); plantas3d: plantas 3D incluídas por ciclo;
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
    precoAnual: p.precoAnual ?? null,
    textoAnual: typeof p.textoAnual === 'string' ? p.textoAnual : '',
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
  return {
    ok: true,
    motivo: null,
    id: dados.novoId(),
    ...base,
    conta: conta.id,
    contaNome: conta.nome || '',
    criadoEm: tempo.agora(),
    disponivel: await liberacaoDisponivel(),
    meios: meios(base.pagamento),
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
  const hoje = tempo.diaLocal();
  // A conta é lida de novo aqui para a assinatura entrar no documento como ele está agora. Renovar o mesmo plano
  // que ainda vale soma o prazo novo ao fim do atual (assinaturaDoPedido); outro plano substitui o atual.
  const contaAgora = base.tipo === 'plano' ? ((await dados.ler('contas', conta.id)) || conta) : conta;
  const atual = contaAgora.assinatura || null;
  const assinatura = base.tipo === 'plano' ? assinaturaDoPedido(base, hoje, atual) : null;
  if (base.tipo === 'plano' && !assinatura) return { gravou: false, linha: null, assinatura: null, invalido: true };
  const inicio = base.tipo === 'plano' ? inicioDoPedido(base, hoje, atual) : null;
  // Plano que não acumula: os Tijolos do app do ciclo 1 valem até o fim dele (o pedido novo é o último: vai até o fim
  // do plano).
  const vence = base.tipo === 'plano' && tijolosVencem(base.item, tabela) ? fimDoCicloDoPedido(inicio, 1, base.ciclos, assinatura.ate) : null;
  const linha = montarMovimento({
    // O id do movimento sai do id do pedido: duas abas (ou dois aparelhos que juntam os dados) liberando o
    // mesmo pedido gravam o MESMO movimento, e a gravação abaixo só acontece se ele ainda não existe.
    id: idDoCredito(pedidoId),
    conta: conta.id,
    obra: null,
    tipo: base.tipo === 'plano' ? 'plano' : 'compra',
    acao: null,
    quantidade: base.tijolos,
    liberacao,
    // No plano, o pedido guarda o período e o dia em que os ciclos dele começam (renovação: depois do fim do atual).
    pedido: {
      tipo: base.tipo, item: base.item, preco: base.preco, periodo: base.periodo, inicio,
    },
    motivo: base.tipo === 'plano' ? motivoDoCreditoDoPlano(base.rotulo, 1, base.ciclos) : base.rotulo,
    // Plano: um crédito por ciclo, cada um com a sua chave; o ciclo 1 entra agora.
    alvo: base.tipo === 'plano' ? alvoDoCiclo(pedidoId, 1) : `pedido/${pedidoId}`,
    ciclo: base.tipo === 'plano' ? 1 : null,
    vence,
    quemNome: conta.nome || '',
    criadoEm: tempo.agora(),
  });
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
