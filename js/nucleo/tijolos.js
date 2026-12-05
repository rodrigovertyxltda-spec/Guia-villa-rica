// Tijolos: créditos de uso do app. Regras puras: sem tela, sem banco, sem rede.
// Todo número (custo, boas-vindas, Tijolos do plano, limite por mês, tamanho e preço do que se compra) vem de
// dados/tijolos.json e chega aqui por parâmetro. Este arquivo não tem nenhum desses números.
//
// Formato de dados/tijolos.json:
//   { sugerido: true, moeda: 'BRL', boasVindas, valorDoTijolo (centavos)|null,
//     acoes: { <id da ação>: { custo, custoAssinante } },
//     pacotes: [{ id, tijolos, preco (centavos)|null, rotulo }],          ← Tijolos avulsos
//     planos: [{ id: 'inicial'|'maior', nome, preco, precoAnual, tijolosPorMes, plantas3d (incluídas por mês),
//                incluso: [texto], limites: { <id da ação>: quantidade por mês } }] }
//   preco e precoAnual: centavos, ou null enquanto o estudo de custos não entrega o valor.
//   limites: quantas vezes por mês a ação sai pelo custo de assinante; vazio = o plano não limita nada.
//
// Movimento do extrato (coleção "tijolos"):
//   { id, conta, obra|null, tipo: 'boas-vindas'|'compra'|'plano'|'gasto'|'ajuste', acao|null, quantidade (+/−),
//     liberacao: 'senha'|null, pedido: { tipo: 'pacote'|'plano', item, preco }|null, criadoEm }
//   e, quando houver: motivo (texto), quemNome (quem tocou), alvo (chave do que foi pago), estornoDe (id do gasto devolvido),
//   plano ('inicial'|'maior': o gasto foi feito dentro desse plano; é o que o limite do mês conta).

import { ehDia, somarDias, diasEntre } from './datas.js';

export const ACOES_QUE_CUSTAM = Object.freeze(['estimativa', 'cotacao', 'fecharSemana', 'materialMes', 'planta3d', 'video']);

export const NOMES_ACOES = Object.freeze({
  estimativa: 'Gerar a estimativa de uma obra nova',
  cotacao: 'Enviar uma cotação',
  fecharSemana: 'Fechar a semana',
  materialMes: 'Gerar o material do mês',
  planta3d: 'Planta 3D',
  video: 'Vídeo da obra',
});

export const TIPOS_DE_MOVIMENTO = Object.freeze(['boas-vindas', 'compra', 'plano', 'gasto', 'ajuste']);

/** Nome de cada tipo de movimento no extrato. A compra de Tijolos se chama "Tijolos avulsos" na tela. */
export const NOMES_DOS_TIPOS = Object.freeze({
  'boas-vindas': 'Boas-vindas',
  compra: 'Tijolos avulsos',
  plano: 'Tijolos do plano',
  gasto: 'Uso do app',
  ajuste: 'Acerto',
});

export const PLANOS = Object.freeze(['nenhum', 'inicial', 'maior']);
export const PERIODOS = Object.freeze(['mensal', 'anual']);

/** Quantos dias vale cada período de plano, a partir da liberação. */
export const DIAS_DO_PERIODO = Object.freeze({ mensal: 30, anual: 365 });

/** Quantos dias antes do fim do plano o cartão da tela inicial começa a avisar. */
export const DIAS_DE_AVISO_DO_FIM = 7;

/** Texto do extrato para o crédito liberado pela senha de liberação. */
export const TEXTO_LIBERADO_POR_SENHA = 'liberado por senha';

/** Tipos de pedido da loja de Tijolos: Tijolos avulsos (lista "pacotes" da tabela) ou plano. */
export const TIPOS_DE_PEDIDO = Object.freeze(['pacote', 'plano']);

function inteiro(valor) {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function ehNumero(valor) {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0;
}

/** Linha do plano na tabela, ou null (plano 'nenhum', desconhecido ou tabela sem a lista). */
export function planoDaTabela(plano, tabela) {
  const lista = tabela && Array.isArray(tabela.planos) ? tabela.planos : [];
  return lista.find((p) => p && p.id === plano && (plano === 'inicial' || plano === 'maior')) || null;
}

/** Linha dos Tijolos avulsos na tabela (lista "pacotes"), ou null. */
export function pacoteDaTabela(id, tabela) {
  const lista = tabela && Array.isArray(tabela.pacotes) ? tabela.pacotes : [];
  return lista.find((p) => p && p.id === id) || null;
}

/**
 * Plano que está valendo hoje. Plano vencido (ate < hoje), desconhecido ou ausente vale como 'nenhum'.
 * Assinatura sem "ate" (formato antigo ou sem prazo) vale enquanto existir.
 * @param {{plano?: string, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {string} hoje dia local 'AAAA-MM-DD'
 * @returns {'nenhum'|'inicial'|'maior'}
 */
export function planoVigente(assinatura, hoje) {
  const plano = assinatura && assinatura.plano;
  if (plano !== 'inicial' && plano !== 'maior') return 'nenhum';
  if (ehDia(assinatura.ate) && ehDia(hoje) && assinatura.ate < hoje) return 'nenhum';
  return plano;
}

/**
 * Último dia de validade de um plano liberado em "desde": o mensal vale 30 dias, o anual 365.
 * @param {string} desde dia local da liberação
 * @param {'mensal'|'anual'} periodo
 * @returns {string|null}
 */
export function fimDoPlano(desde, periodo) {
  if (!ehDia(desde) || !Object.hasOwn(DIAS_DO_PERIODO, periodo)) return null;
  return somarDias(desde, DIAS_DO_PERIODO[periodo]);
}

/** A conta tem assinatura valendo hoje? */
export function ehAssinante(conta, hoje) {
  return planoVigente(conta && conta.assinatura, hoje) !== 'nenhum';
}

/** Limite por mês que o plano dá para a ação, ou null se o plano não limita essa ação. */
export function limiteDoPlano(acao, plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  const limites = linha && linha.limites && typeof linha.limites === 'object' ? linha.limites : null;
  return limites && Object.hasOwn(limites, acao) && ehNumero(limites[acao]) ? Math.round(limites[acao]) : null;
}

function usados(acao, quem) {
  const uso = quem && quem.usoNoMes && typeof quem.usoNoMes === 'object' && Object.hasOwn(quem.usoNoMes, acao) ? quem.usoNoMes[acao] : undefined;
  if (uso !== undefined) return inteiro(uso);
  return acao === 'planta3d' ? inteiro(quem && quem.plantas3dNoMes) : 0;
}

/**
 * O assinante já chegou ao limite do plano para esta ação neste mês? (Quem não assina não tem limite: paga sempre.)
 * @returns {boolean}
 */
export function noLimiteDoPlano(acao, quem, tabela) {
  const plano = quem && quem.plano;
  if (plano !== 'inicial' && plano !== 'maior') return false;
  const limite = limiteDoPlano(acao, plano, tabela);
  return limite !== null && usados(acao, quem) >= limite;
}

/** Quantas plantas 3D o plano inclui por mês, sem gastar Tijolos. Plano sem esse número (ou 'nenhum'): zero. */
export function plantasDoPlano(plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  return inteiro(linha && linha.plantas3d);
}

/**
 * Esta planta 3D ainda é uma das incluídas no plano neste mês?
 * @param {string} acao
 * @param {{plano?: string, usoNoMes?: Record<string, number>, plantas3dNoMes?: number}} quem
 * @returns {boolean}
 */
export function inclusaNoPlano(acao, quem, tabela) {
  if (acao !== 'planta3d') return false;
  return usados(acao, quem) < plantasDoPlano(quem && quem.plano, tabela);
}

/**
 * O plano conta os usos desta ação no mês (porque tem limite para ela, ou porque inclui algumas)?
 * Quando conta, até o uso sem custo vai para o extrato: é por ele que o app sabe quantos já saíram no mês.
 * @returns {boolean}
 */
export function contaUsoNoPlano(acao, plano, tabela) {
  if (plano !== 'inicial' && plano !== 'maior') return false;
  return limiteDoPlano(acao, plano, tabela) !== null || (acao === 'planta3d' && plantasDoPlano(plano, tabela) > 0);
}

/**
 * Quantos Tijolos a ação custa.
 * - Quem não assina paga `custo`.
 * - Quem assina ('inicial' ou 'maior', já conferido com planoVigente) paga `custoAssinante`, até o limite por mês
 *   que o plano dá para a ação; do limite em diante, paga o `custo` de quem não assina.
 * - Planta 3D: as que o plano inclui por mês (`plantas3d`) não gastam nada; depois delas, vale a regra de cima.
 * Ação que custa e não tem número na tabela dá ERRO: tabela com defeito não pode virar "tudo de graça".
 * @param {string} acao id da ação (ACOES_QUE_CUSTAM). Qualquer outra ação custa zero.
 * @param {{plano?: string, usoNoMes?: Record<string, number>, plantas3dNoMes?: number}} quem
 *        plano: o que vale hoje na conta do titular; usoNoMes: quantas vezes cada ação já foi usada neste mês
 *        do calendário; plantas3dNoMes: o mesmo, só para a planta 3D (vale se usoNoMes não trouxer).
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @returns {number}
 */
export function custo(acao, quem, tabela) {
  if (!ACOES_QUE_CUSTAM.includes(acao)) return 0;
  const linha = tabela && tabela.acoes && Object.hasOwn(tabela.acoes, acao) ? tabela.acoes[acao] : null;
  if (!linha || !ehNumero(linha.custo)) throw new Error(`tabela de Tijolos sem o custo da ação "${acao}"`);
  const plano = quem && quem.plano;
  const assinante = plano === 'inicial' || plano === 'maior';
  if (!assinante || noLimiteDoPlano(acao, quem, tabela)) return Math.round(linha.custo);
  if (!ehNumero(linha.custoAssinante)) throw new Error(`tabela de Tijolos sem o custo de assinante da ação "${acao}"`);
  if (inclusaNoPlano(acao, quem, tabela)) return 0;
  return Math.round(linha.custoAssinante);
}

/**
 * O assinante paga esta ação porque o que o plano dava no mês acabou: passou do limite da ação, ou já usou as
 * plantas 3D incluídas. Plano que não limita nem inclui a ação nunca cai aqui.
 * @returns {boolean}
 */
export function acabouOQueOPlanoDa(acao, quem, tabela) {
  if (noLimiteDoPlano(acao, quem, tabela)) return true;
  const plano = quem && quem.plano;
  return acao === 'planta3d' && plantasDoPlano(plano, tabela) > 0 && !inclusaNoPlano(acao, quem, tabela);
}

/**
 * Diz se o saldo cobre a ação. Ação sem custo passa sempre, com qualquer saldo.
 * @returns {{ok: boolean, custo: number, falta: number, limite: boolean}}
 *   limite: true quando o assinante paga porque chegou ao limite do plano no mês (ou já usou as plantas 3D incluídas).
 */
export function podeGastar(saldoAtual, acao, quem, tabela) {
  const valor = custo(acao, quem, tabela);
  const tem = Math.max(0, Math.round(Number(saldoAtual) || 0));
  const falta = Math.max(0, valor - tem);
  return { ok: valor === 0 || falta === 0, custo: valor, falta, limite: valor > 0 && acabouOQueOPlanoDa(acao, quem, tabela) };
}

/**
 * Soma os movimentos do extrato de uma conta. É sempre a soma, sem corte: o saldo não fica negativo porque o gasto
 * só é gravado quando o saldo cobre (permissoes.gastar confere e grava na mesma transação). Se mesmo assim a soma
 * der menos que zero (extrato mexido, defeito), o número aparece como é e sai um erro no console: esconder
 * a diferença faria a próxima compra "sumir" com parte dos Tijolos.
 */
export function saldo(movimentos) {
  let total = 0;
  for (const m of movimentos || []) {
    if (m && !m.removido) total += Math.round(Number(m.quantidade) || 0);
  }
  if (total < 0) console.error(`Tijolos: a soma do extrato deu ${total}. O saldo nunca deveria ficar negativo.`);
  return total;
}

/**
 * Quantas vezes cada ação foi usada em um mês do calendário: conta os gastos e desconta os que foram devolvidos.
 * Com `plano`, conta só o que foi feito DENTRO do plano que vale hoje: o gasto marcado com o plano (campo `plano`
 * do movimento, gravado por permissoes.gastar quando a conta assina) e feito a partir do dia do início do plano.
 * O que a pessoa fez antes de assinar, pagando o preço de quem não assina, não come o limite do plano (nem no
 * mesmo dia da assinatura). A devolução só desconta o gasto que entrou na conta.
 * @param {object[]} movimentos extrato da conta
 * @param {string} mes 'AAAA-MM'
 * @param {(instante: string) => string} mesDe devolve o mês local de um instante (js/tempo.js: mesLocal)
 * @param {{desde?: string|null, diaDe?: (instante: string) => string}} [plano] desde: dia local do início do plano;
 *   diaDe: devolve o dia local de um instante (js/tempo.js: diaLocal). Sem os dois, conta o mês inteiro.
 * @returns {Record<string, number>}
 */
export function usoNoMes(movimentos, mes, mesDe, plano = {}) {
  const doPlano = Boolean(plano && ehDia(plano.desde) && typeof plano.diaDe === 'function');
  const uso = {};
  const contados = new Set();
  const lista = (movimentos || []).filter((m) => m && !m.removido && m.acao && mesDe(m.criadoEm) === mes);
  for (const m of lista) {
    if (m.tipo !== 'gasto') continue;
    if (doPlano && (!(m.plano === 'inicial' || m.plano === 'maior') || plano.diaDe(m.criadoEm) < plano.desde)) continue;
    uso[m.acao] = (uso[m.acao] || 0) + 1;
    contados.add(m.id);
  }
  for (const m of lista) {
    if (m.tipo !== 'ajuste' || !m.estornoDe) continue;
    if (doPlano && !contados.has(m.estornoDe)) continue;
    uso[m.acao] = (uso[m.acao] || 0) - 1;
  }
  for (const acao of Object.keys(uso)) uso[acao] = Math.max(0, uso[acao]);
  return uso;
}

/**
 * O gasto com esta chave ("alvo") já foi feito e não foi devolvido? Devolve o movimento, ou null.
 * É o que impede cobrar duas vezes a mesma coisa (dois toques, duas abas, tentar de novo).
 * @param {object[]} movimentos extrato da conta
 * @param {string} acao
 * @param {string} alvo chave do que está sendo pago, por exemplo 'cotacoes/<id>'
 */
export function gastoJaFeito(movimentos, acao, alvo) {
  if (!alvo) return null;
  const devolvidos = new Set((movimentos || []).filter((m) => m && !m.removido && m.tipo === 'ajuste' && m.estornoDe).map((m) => m.estornoDe));
  return (movimentos || []).find((m) => m && !m.removido && m.tipo === 'gasto' && m.acao === acao && m.alvo === alvo && !devolvidos.has(m.id)) || null;
}

/**
 * Monta um movimento do extrato. Não grava nada: devolve o documento da coleção "tijolos".
 * @param {{id: string, conta: string, tipo: string, quantidade: number, criadoEm: string, obra?: string|null, acao?: string|null,
 *   liberacao?: 'senha'|null, pedido?: {tipo: 'pacote'|'plano', item: string, preco: number|null}|null,
 *   motivo?: string, quemNome?: string, alvo?: string, estornoDe?: string, plano?: 'inicial'|'maior'}} m
 */
export function movimento(m) {
  if (!TIPOS_DE_MOVIMENTO.includes(m.tipo)) throw new Error(`tipo de movimento desconhecido: ${m.tipo}`);
  const pronto = {
    id: m.id,
    conta: m.conta,
    obra: m.obra || null,
    tipo: m.tipo,
    acao: m.acao || null,
    quantidade: Math.round(Number(m.quantidade) || 0),
    liberacao: m.liberacao === 'senha' ? 'senha' : null,
    pedido: m.pedido ? { tipo: m.pedido.tipo, item: m.pedido.item, preco: m.pedido.preco ?? null } : null,
    criadoEm: m.criadoEm,
  };
  if (m.motivo) pronto.motivo = String(m.motivo);
  if (m.quemNome) pronto.quemNome = String(m.quemNome);
  if (m.alvo) pronto.alvo = String(m.alvo);
  if (m.estornoDe) pronto.estornoDe = String(m.estornoDe);
  // Gasto feito dentro de um plano: o plano que valia (é por ele que o limite do mês conta só o que é do plano).
  if (m.plano === 'inicial' || m.plano === 'maior') pronto.plano = m.plano;
  return pronto;
}

/** Texto de um movimento para o extrato: o motivo escrito, ou o nome da ação, ou o nome do tipo. */
export function textoDoMovimento(m) {
  if (!m) return '';
  return m.motivo || (m.tipo === 'gasto' && NOMES_ACOES[m.acao]) || NOMES_DOS_TIPOS[m.tipo] || '';
}

/**
 * A frase de quando os Tijolos não cobrem a ação: "acabaram" com saldo zero, "não bastam" com saldo acima de zero.
 * @param {{saldo?: number, convidado?: boolean}} quem saldo da conta que paga; convidado: quem está na tela não é o titular
 * @returns {string}
 */
export function textoDeFalta(quem) {
  const temAlgum = Math.round(Number(quem && quem.saldo) || 0) > 0;
  if (quem && quem.convidado) return temAlgum ? 'Os Tijolos do titular da obra não bastam para esta ação.' : 'Os Tijolos do titular da obra acabaram.';
  return temAlgum ? 'Os seus Tijolos não bastam para esta ação.' : 'Os seus Tijolos acabaram.';
}

/**
 * O que a folha de trava mostra quando a ação com custo não pode acontecer. É a mesma folha para todas as ações.
 * O convidado não compra nem assina (os Tijolos são da conta do titular): vê "aguardando o titular", sem botões.
 * Saldo zero: "acabaram". Saldo que existe mas não cobre: "não bastam" (a trava vale também com saldo acima de zero).
 * @param {{falta: number, limite?: boolean, convidado?: boolean, saldo?: number}} trava o que podeGastar devolveu,
 *   mais quem está na tela e o saldo (sem o saldo, vale como zero)
 * @returns {{titulo: string, texto: string, botoes: Array<{id: 'comprar'|'planos', rotulo: string}>, aguardando: boolean}}
 */
export function folhaDeTrava(trava) {
  const falta = inteiro(trava && trava.falta);
  const limite = !!(trava && trava.limite);
  const convidado = !!(trava && trava.convidado);
  const quantos = falta === 1 ? 'Falta 1 Tijolo' : `Faltam ${falta} Tijolos`;
  let titulo = quantos;
  if (limite) titulo = convidado ? 'O plano do titular chegou ao limite neste mês' : 'Você chegou ao limite do plano neste mês';
  const partes = [];
  if (limite) partes.push(`Daqui em diante esta ação custa Tijolos. ${quantos}.`);
  else partes.push(textoDeFalta({ saldo: trava && trava.saldo, convidado }));
  if (convidado) partes.push('Aguardando o titular.');
  partes.push('O que já está registrado continua aberto para ver.');
  return {
    titulo,
    texto: partes.join(' '),
    botoes: convidado ? [] : [{ id: 'comprar', rotulo: 'Comprar Tijolos' }, { id: 'planos', rotulo: 'Ver planos' }],
    aguardando: convidado,
  };
}

/** Segunda linha do movimento no extrato: "liberado por senha" quando o crédito veio da senha de liberação. */
export function detalheDoMovimento(m) {
  return m && m.liberacao === 'senha' ? TEXTO_LIBERADO_POR_SENHA : '';
}

/** Tijolos de boas-vindas da tabela. */
export function boasVindas(tabela) {
  return inteiro(tabela && tabela.boasVindas);
}

/** Tijolos que o plano dá a cada liberação. Plano desconhecido ou "nenhum": zero. */
export function tijolosDoPlano(plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  return inteiro(linha && linha.tijolosPorMes);
}

/**
 * Quantos Tijolos um pedido põe na conta: os do pacote avulso, ou os do plano (a cada liberação).
 * Pedido de item que não está na tabela não credita nada.
 * @param {{tipo: 'pacote'|'plano', item: string}} pedido
 * @param {object} tabela
 * @returns {number}
 */
export function creditoDoPedido(pedido, tabela) {
  if (!pedido) return 0;
  if (pedido.tipo === 'pacote') return inteiro(pacoteDaTabela(pedido.item, tabela)?.tijolos);
  if (pedido.tipo === 'plano') return tijolosDoPlano(pedido.item, tabela);
  return 0;
}

/**
 * Preço do item de um pedido, em centavos, como está na tabela (null enquanto o dono não define).
 * @param {{tipo: 'pacote'|'plano', item: string, periodo?: 'mensal'|'anual'}} pedido
 */
export function precoDoPedido(pedido, tabela) {
  if (!pedido) return null;
  if (pedido.tipo === 'pacote') return pacoteDaTabela(pedido.item, tabela)?.preco ?? null;
  if (pedido.tipo === 'plano') {
    const linha = planoDaTabela(pedido.item, tabela);
    return (pedido.periodo === 'anual' ? linha?.precoAnual : linha?.preco) ?? null;
  }
  return null;
}

/**
 * Pedido da loja de Tijolos, montado só com o que a tabela diz: o que é, quantos Tijolos entram e o valor sugerido.
 * Não grava nada. Item que a tabela não tem, tipo desconhecido ou período que não existe: null.
 * @param {{tipo: 'pacote'|'plano', item: string, periodo?: 'mensal'|'anual'}} escolha plano sem período vale 'mensal'
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @returns {{tipo: 'pacote'|'plano', item: string, periodo: 'mensal'|'anual'|null, rotulo: string, tijolos: number,
 *   preco: number|null, dias: number|null, incluso: string[], sugerido: true}|null}
 *   preco: centavos (do mês ou do ano, conforme o período), ou null enquanto não foi definido;
 *   dias: quantos dias o plano vale a partir da liberação (null no pedido de Tijolos avulsos).
 */
export function montarPedido(escolha, tabela) {
  if (!escolha || !TIPOS_DE_PEDIDO.includes(escolha.tipo)) return null;
  if (escolha.tipo === 'pacote') {
    const linha = pacoteDaTabela(escolha.item, tabela);
    if (!linha || !inteiro(linha.tijolos)) return null;
    const pedido = { tipo: 'pacote', item: linha.id, periodo: null };
    return {
      ...pedido,
      rotulo: String(linha.rotulo || NOMES_DOS_TIPOS.compra),
      tijolos: creditoDoPedido(pedido, tabela),
      preco: precoDoPedido(pedido, tabela),
      dias: null,
      incluso: [],
      sugerido: true,
    };
  }
  const linha = planoDaTabela(escolha.item, tabela);
  const periodo = escolha.periodo === undefined || escolha.periodo === null ? PERIODOS[0] : escolha.periodo;
  if (!linha || !PERIODOS.includes(periodo)) return null;
  const pedido = { tipo: 'plano', item: linha.id, periodo };
  return {
    ...pedido,
    rotulo: String(linha.nome || linha.id),
    tijolos: creditoDoPedido(pedido, tabela),
    preco: precoDoPedido(pedido, tabela),
    dias: DIAS_DO_PERIODO[periodo],
    incluso: Array.isArray(linha.incluso) ? linha.incluso.map(String) : [],
    sugerido: true,
  };
}

/**
 * Assinatura que a conta passa a ter quando um pedido de plano é liberado: vale a partir do dia da liberação,
 * 30 dias no mensal e 365 no anual.
 * Renovar o MESMO plano enquanto ele ainda vale não perde os dias que faltavam: o prazo novo começa a contar do
 * fim do atual (o início, `desde`, continua o mesmo: é o mesmo plano, sem interrupção).
 * Outro plano, ou o mesmo já vencido: começa no dia da liberação e substitui o que havia (a tela avisa antes; veja
 * trocaDePlano).
 * @param {{tipo: string, item: string, periodo?: string|null}} pedido
 * @param {string} hoje dia local da liberação
 * @param {{plano?: string, periodo?: string|null, desde?: string|null, ate?: string|null}|null} [atual] contas.assinatura de hoje
 * @returns {{plano: 'inicial'|'maior', periodo: 'mensal'|'anual', desde: string, ate: string}|null} null se o pedido não é de plano
 */
export function assinaturaDoPedido(pedido, hoje, atual = null) {
  if (!pedido || pedido.tipo !== 'plano' || (pedido.item !== 'inicial' && pedido.item !== 'maior')) return null;
  const periodo = PERIODOS.includes(pedido.periodo) ? pedido.periodo : PERIODOS[0];
  const renova = planoVigente(atual, hoje) === pedido.item && ehDia(atual.ate) && ehDia(hoje) && atual.ate >= hoje;
  if (renova) {
    const ate = fimDoPlano(atual.ate, periodo);
    const desde = ehDia(atual.desde) && atual.desde <= hoje ? atual.desde : hoje;
    return ate ? { plano: pedido.item, periodo, desde, ate } : null;
  }
  const ate = fimDoPlano(hoje, periodo);
  return ate ? { plano: pedido.item, periodo, desde: hoje, ate } : null;
}

/**
 * Liberar este pedido troca um plano que ainda vale por OUTRO? A tela mostra o aviso antes de a pessoa pagar.
 * @param {{tipo: string, item: string}} pedido
 * @param {object|null} atual contas.assinatura
 * @param {string} hoje dia local
 * @param {object} tabela conteúdo de dados/tijolos.json (para o nome do plano atual)
 * @returns {{plano: string, nome: string, ate: string|null}|null} o plano que sai, ou null se não troca nada
 */
export function trocaDePlano(pedido, atual, hoje, tabela) {
  if (!pedido || pedido.tipo !== 'plano') return null;
  const vigente = planoVigente(atual, hoje);
  if (vigente === 'nenhum' || vigente === pedido.item) return null;
  const linha = planoDaTabela(vigente, tabela);
  return { plano: vigente, nome: String((linha && linha.nome) || vigente), ate: ehDia(atual.ate) ? atual.ate : null };
}

/** O que a tela mostra no lugar do preço em reais enquanto o dono não define o valor (preço null na tabela). */
export const TEXTO_VALOR_A_DEFINIR = 'valor a definir';

/**
 * Quanto custa cada ação, para a tabela da loja: uma linha por ação que custa, na ordem de ACOES_QUE_CUSTAM,
 * com os números como estão em dados/tijolos.json. Número que falta ou está quebrado vem null (a tela mostra
 * "a definir"); a cobrança de verdade continua passando por custo(), que dá erro nesse caso.
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @returns {{acao: string, nome: string, custo: number|null, custoAssinante: number|null}[]}
 */
export function tabelaDeCustos(tabela) {
  const acoes = tabela && tabela.acoes && typeof tabela.acoes === 'object' ? tabela.acoes : {};
  return ACOES_QUE_CUSTAM.filter((acao) => Object.hasOwn(acoes, acao)).map((acao) => {
    const linha = acoes[acao] || {};
    return {
      acao,
      nome: NOMES_ACOES[acao],
      custo: ehNumero(linha.custo) ? Math.round(linha.custo) : null,
      custoAssinante: ehNumero(linha.custoAssinante) ? Math.round(linha.custoAssinante) : null,
    };
  });
}

/**
 * Limites por mês do plano, para a tela: quantas vezes cada ação sai pelo custo de assinante no mês do calendário.
 * Acima disso, a ação custa como para quem não assina. Plano sem limites (ou 'nenhum'): lista vazia.
 * @returns {{acao: string, nome: string, vezes: number}[]}
 */
export function limitesDoPlanoNaTela(plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  const limites = linha && linha.limites && typeof linha.limites === 'object' ? linha.limites : {};
  // Só as ações da tabela: chave que não é ação (erro de digitação na tabela) não vira linha na tela.
  const deFora = Object.keys(limites).filter((acao) => !ACOES_QUE_CUSTAM.includes(acao));
  if (deFora.length) console.warn(`Tijolos: limites do plano "${plano}" com chave que não é ação: ${deFora.join(', ')}. Ficam de fora.`);
  return ACOES_QUE_CUSTAM
    .filter((acao) => Object.hasOwn(limites, acao) && ehNumero(limites[acao]))
    .map((acao) => ({ acao, nome: NOMES_ACOES[acao], vezes: Math.round(limites[acao]) }));
}

/**
 * Situação do plano da conta para a tela de Tijolos: o que vale hoje, até quando e quantos dias faltam.
 * Plano que venceu volta como 'nenhum', com `venceuEm` (o último dia em que valeu): os dados nunca ficam presos,
 * só as ações voltam a custar.
 * @param {{plano?: string, periodo?: string|null, desde?: string|null, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {string} hoje dia local
 * @param {object} tabela conteúdo de dados/tijolos.json (para o nome do plano)
 * @returns {{plano: 'nenhum'|'inicial'|'maior', nome: string, periodo: 'mensal'|'anual'|null, desde: string|null,
 *   ate: string|null, dias: number|null, venceuEm: string|null}}
 *   dias: quantos dias faltam para o fim (0 = acaba hoje); null sem plano ou sem prazo.
 */
export function situacaoDoPlano(assinatura, hoje, tabela) {
  const plano = planoVigente(assinatura, hoje);
  if (plano === 'nenhum') {
    const tinha = assinatura && (assinatura.plano === 'inicial' || assinatura.plano === 'maior') && ehDia(assinatura.ate) ? assinatura.ate : null;
    return { plano, nome: 'Sem plano', periodo: null, desde: null, ate: null, dias: null, venceuEm: tinha };
  }
  const linha = planoDaTabela(plano, tabela);
  const ate = ehDia(assinatura.ate) ? assinatura.ate : null;
  return {
    plano,
    nome: String((linha && linha.nome) || plano),
    periodo: PERIODOS.includes(assinatura.periodo) ? assinatura.periodo : null,
    desde: ehDia(assinatura.desde) ? assinatura.desde : null,
    ate,
    dias: ate && ehDia(hoje) ? diasEntre(hoje, ate) : null,
    venceuEm: null,
  };
}

/**
 * O plano está perto do fim? Devolve quantos dias faltam quando faltam 7 ou menos (0 = acaba hoje); senão null.
 * Plano vencido, sem prazo gravado ou "nenhum": null. É o que decide o cartão de aviso da tela inicial.
 * @param {{plano?: string, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {string} hoje dia local
 * @returns {{plano: 'inicial'|'maior', ate: string, dias: number}|null}
 */
export function planoPertoDoFim(assinatura, hoje) {
  const plano = planoVigente(assinatura, hoje);
  if (plano === 'nenhum' || !ehDia(assinatura.ate) || !ehDia(hoje)) return null;
  const dias = diasEntre(hoje, assinatura.ate);
  return dias >= 0 && dias <= DIAS_DE_AVISO_DO_FIM ? { plano, ate: assinatura.ate, dias } : null;
}

/**
 * Conferência barata de um backup (não é proteção de verdade: quem mexe no arquivo também pode mexer nisto).
 * Aponta o que não bate com a tabela do app: Tijolos de boas-vindas diferentes da tabela ou repetidos na mesma
 * conta, Tijolos de um pedido (avulsos ou do plano) diferentes do que a tabela dá para ele, e plano com prazo
 * longe demais (mais de dois anos depois de hoje) ou que a tabela não tem.
 * Uma tabela que mudou de valores depois do backup também aparece aqui: por isso a tela só avisa, não recusa.
 * @param {{colecao: string, doc: object}[]} pares documentos do backup
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @param {string} hoje dia local
 * @returns {{tijolos: object[], contas: object[], total: number}} os movimentos e as contas que não batem
 */
export function conferirTijolosDoBackup(pares, tabela, hoje) {
  const lista = Array.isArray(pares) ? pares : [];
  const tijolos = [];
  const contas = [];
  const boasVindasPorConta = new Map();
  const esperadoDasBoasVindas = boasVindas(tabela);
  for (const par of lista) {
    if (!par || par.colecao !== 'tijolos' || !par.doc || par.doc.removido) continue;
    const m = par.doc;
    const quantidade = Math.round(Number(m.quantidade) || 0);
    if (m.tipo === 'boas-vindas') {
      const vezes = (boasVindasPorConta.get(m.conta) || 0) + 1;
      boasVindasPorConta.set(m.conta, vezes);
      if (quantidade !== esperadoDasBoasVindas || vezes > 1) tijolos.push(m);
    } else if ((m.tipo === 'compra' || m.tipo === 'plano') && m.pedido) {
      if (quantidade !== creditoDoPedido(m.pedido, tabela)) tijolos.push(m);
    }
  }
  // Dois anos à frente: um plano anual renovado antes do fim chega perto disso; mais longe que isso não bate.
  const limite = ehDia(hoje) ? somarDias(hoje, DIAS_DO_PERIODO.anual + DIAS_DO_PERIODO.anual) : null;
  for (const par of lista) {
    if (!par || par.colecao !== 'contas' || !par.doc || par.doc.removido) continue;
    const a = par.doc.assinatura;
    if (!a || (a.plano !== 'inicial' && a.plano !== 'maior')) continue;
    if (!planoDaTabela(a.plano, tabela) || (ehDia(a.ate) && limite && a.ate > limite)) contas.push(par.doc);
  }
  return { tijolos, contas, total: tijolos.length + contas.length };
}
