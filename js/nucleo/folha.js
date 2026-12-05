// Folha de pagamento da equipe: quanto cada pessoa tem a receber em um período, por combinado.
// O app só calcula, mostra e registra: quem paga é a pessoa, por fora.
// Empregado registrado (carteira assinada) não é calculado aqui.

import { vale } from './modelo.js';
import { arredondar, vezes, porcento, formatarReais, formatarQuantidade, limitarPercentual } from './dinheiro.js';
import {
  ehDia, noPeriodo, somarDias, diaDaSemana, diaDaSemanaAnterior, diaDoInstante, ultimoDiaDoMes, mesDoDia, somarMeses,
  formatarDiaCurto, DIA_DE_FECHAMENTO_PADRAO,
} from './datas.js';
import { percentualConfirmadoDaEtapa } from './medicoes.js';

/** @typedef {import('./modelo.js').PessoaDaEquipe} PessoaDaEquipe */
/** @typedef {import('./modelo.js').Combinado} Combinado */
/** @typedef {import('./modelo.js').Presenca} Presenca */
/** @typedef {import('./modelo.js').Vale} Vale */
/** @typedef {import('./modelo.js').Medicao} Medicao */
/** @typedef {import('./modelo.js').Pagamento} Pagamento */
/** @typedef {import('./modelo.js').LinhaDePagamento} LinhaDePagamento */

/** Textos fixos pedidos pelo dono do produto; não mude sem falar com ele. */
export const AVISO_REGISTRADO = 'peça a folha ao seu contador';
export const AVISO_PESSOA_REMOVIDA = 'pessoa removida';
export const AVISO_PAGAR_PESSOAS = 'pagar pessoas tem regras próprias: confirme com seu contador';
export const TITULO_DO_COMPROVANTE = 'Comprovante de controle da obra';
export const FRASE_DO_COMPROVANTE = 'gerado por quem pagou; não substitui recibo assinado';

/**
 * @typedef {object} DadosDaFolha
 * @property {PessoaDaEquipe[]} equipe
 * @property {Combinado[]} combinados
 * @property {Presenca[]} [presencas]
 * @property {Vale[]} [vales]
 * @property {Medicao[]} [medicoes]
 * @property {Pagamento[]} [pagamentos]
 */

/**
 * @typedef {object} OpcoesDaFolha
 * @property {Record<string, number>} [areasMedidas] área medida corrigida à mão, por id de combinado (forma m2)
 * @property {number} [diaFechamento] dia da semana usado no fixo semanal sem dia marcado
 */

/**
 * @typedef {object} Periodo
 * @property {string|null} [de] primeiro dia. null: aberto, desde o começo (pessoa que nunca foi paga).
 *   Sem a propriedade (undefined), calcularFolha usa o período de cada pessoa: veja periodoDaPessoa.
 * @property {string} ate último dia: o dia de fechamento mais recente pelo calendário
 */

/**
 * @typedef {object} CalculoDaPessoa
 * @property {string} pessoa id em equipe
 * @property {string} nome
 * @property {string} funcao
 * @property {boolean} registrado
 * @property {boolean} calculada falso para quem tem carteira assinada
 * @property {boolean} removida a pessoa foi removida da obra e ainda tem valor em aberto
 * @property {string|null} aviso 'peça a folha ao seu contador' (registrado), 'pessoa removida', ou null
 * @property {LinhaDePagamento[]} linhas
 * @property {number} bruto soma dos combinados
 * @property {number} valesPendentes vales ainda não descontados até o fim do período
 * @property {number} vales quanto de vale é descontado neste pagamento
 * @property {number} valesQueSobram o que fica para o pagamento seguinte
 * @property {number} valor total a pagar, nunca negativo
 * @property {{de: string|null, ate: string}} periodo período usado no cálculo desta pessoa
 */

const duasCasas = (n) => arredondar(n * 100) / 100;
const pontos = (n) => `${formatarQuantidade(n, 2)}%`;

/**
 * Quanto de um vale ainda não foi descontado em pagamento.
 * @param {Vale} valeDado
 * @returns {number}
 */
export function saldoDoVale(valeDado) {
  return Math.max(0, arredondar(Number(valeDado?.valor) || 0) - arredondar(Number(valeDado?.descontado) || 0));
}

/**
 * Último dia já pago de uma pessoa: o maior fim de período dos pagamentos PAGOS dela.
 * Pagamento "a pagar" não conta. Quem nunca foi pago: null.
 * @param {Pagamento[]} pagamentos
 * @param {string} pessoaId
 * @returns {string|null}
 */
export function ultimoDiaPago(pagamentos, pessoaId) {
  let ultimo = null;
  for (const p of pagamentos || []) {
    if (!vale(p) || p.pessoa !== pessoaId || p.situacao !== 'pago' || !ehDia(p.periodo?.ate)) continue;
    if (!ultimo || p.periodo.ate > ultimo) ultimo = p.periodo.ate;
  }
  return ultimo;
}

/**
 * Dia de fechamento mais recente pelo calendário: hoje, se hoje cai no dia da semana do fechamento;
 * senão o último que passou. Não depende de alguém ter tocado em "Fechar a semana".
 * @param {string} hoje
 * @param {number} [diaFechamento] 0 = domingo … 5 = sexta (padrão)
 * @returns {string}
 */
export function ultimoDiaDeFechamento(hoje, diaFechamento) {
  if (!ehDia(hoje)) throw new Error('falta o dia de hoje');
  const dia = Number.isInteger(diaFechamento) && diaFechamento >= 0 && diaFechamento <= 6 ? diaFechamento : DIA_DE_FECHAMENTO_PADRAO;
  return diaDaSemanaAnterior(hoje, dia);
}

/**
 * Período da folha de UMA pessoa: do dia seguinte ao fim do último período pago dela (aberto, null,
 * se ela nunca foi paga: entra tudo o que ainda não foi pago) até o dia de fechamento mais recente.
 * @param {string} pessoaId
 * @param {Pagamento[]} pagamentos
 * @param {string} ate dia de fechamento mais recente (ultimoDiaDeFechamento)
 * @returns {{de: string|null, ate: string}}
 */
export function periodoDaPessoa(pessoaId, pagamentos, ate) {
  const pago = ultimoDiaPago(pagamentos, pessoaId);
  return { de: pago ? somarDias(pago, 1) : null, ate };
}

function combinadoAtivo(combinado) {
  return vale(combinado) && combinado.ativo !== false;
}

/**
 * Pagamentos que já "ocuparam" dias, percentuais e vales de uma pessoa: os pagos e os que
 * estão a pagar de outro fechamento. O que está a pagar com o mesmo fim de período é o
 * próprio cálculo de agora, e será refeito.
 */
function pagamentosLancados(pagamentos, pessoaId, periodo) {
  return (pagamentos || []).filter((p) => vale(p) && p.pessoa === pessoaId
    && (p.situacao === 'pago' || p.periodo?.ate !== periodo.ate));
}

function linhasLancadas(lancados, combinadoId) {
  return lancados.flatMap((p) => (p.linhas || []).filter((l) => l.combinado === combinadoId));
}

function fracaoValida(fracao) {
  const numero = Number(fracao);
  if (!Number.isFinite(numero) || numero <= 0) return 0;
  return Math.min(1, numero);
}

/**
 * Diária: soma das frações de presença no período × valor do dia. Meio dia vale 0,5.
 * Cada dia conta no máximo um dia inteiro, e dia já pago não entra de novo.
 */
function linhaDeDiaria(combinado, dados, periodo, lancadas) {
  const jaLancados = new Set(lancadas.flatMap((l) => l.dias || []));
  const porDia = new Map();
  for (const presenca of dados.presencas || []) {
    if (!vale(presenca) || presenca.pessoa !== combinado.pessoa) continue;
    if (!noPeriodo(presenca.dia, periodo) || jaLancados.has(presenca.dia)) continue;
    porDia.set(presenca.dia, Math.min(1, (porDia.get(presenca.dia) ?? 0) + fracaoValida(presenca.fracao)));
  }
  const dias = [...porDia.keys()].filter((dia) => porDia.get(dia) > 0).sort();
  const fracoes = dias.reduce((soma, dia) => soma + porDia.get(dia), 0);
  const valorDoDia = arredondar(Number(combinado.valor) || 0);
  return {
    combinado: combinado.id,
    forma: 'diaria',
    base: `${formatarQuantidade(fracoes, 1)} ${fracoes === 1 ? 'dia' : 'dias'} × ${formatarReais(valorDoDia)}`,
    valor: vezes(fracoes, valorDoDia),
    dias,
    fracoes,
  };
}

/**
 * Percentual medido de um combinado por empreitada ou por m²: média dos percentuais
 * CONFIRMADOS das etapas do combinado (etapa sem medição confirmada vale zero).
 * @param {Combinado} combinado
 * @param {Medicao[]} medicoes
 * @returns {number} de 0 a 100, com até duas casas
 */
export function percentualMedido(combinado, medicoes) {
  const etapas = (combinado?.etapas || []).filter(Boolean);
  if (etapas.length === 0) return 0;
  const soma = etapas.reduce((total, etapa) => total + percentualConfirmadoDaEtapa(etapa, medicoes), 0);
  return duasCasas(limitarPercentual(soma / etapas.length));
}

/**
 * Valor total de um combinado por empreitada (o valor combinado) ou por m² (área total × preço por m²).
 * @param {Combinado} combinado
 * @returns {number}
 */
export function valorCombinado(combinado) {
  if (combinado.forma === 'm2') return vezes(Number(combinado.areaTotal) || 0, Number(combinado.valor) || 0);
  return arredondar(Number(combinado.valor) || 0);
}

/**
 * Empreitada e m²: a pagar = (percentual medido − percentual já pago) × valor combinado,
 * nunca menor que zero. Percentual que diminui paga zero.
 */
function linhaPorMedicao(combinado, dados, lancadas, opcoes) {
  const total = valorCombinado(combinado);
  const areaTotal = Number(combinado.areaTotal) || 0;
  let medido = percentualMedido(combinado, dados.medicoes);
  const areaCorrigida = combinado.forma === 'm2' ? opcoes?.areasMedidas?.[combinado.id] : undefined;
  if (areaCorrigida !== undefined && areaCorrigida !== null && Number.isFinite(Number(areaCorrigida)) && areaTotal > 0) {
    medido = duasCasas(limitarPercentual((Number(areaCorrigida) / areaTotal) * 100));
  }
  const antes = Math.max(
    limitarPercentual(combinado.percentualPago ?? 0),
    ...lancadas.map((l) => limitarPercentual(l.percentualMedido ?? 0)),
  );
  const valor = Math.max(0, porcento(total, medido) - porcento(total, antes));
  let base;
  if (medido < antes) {
    base = `medição em ${pontos(medido)}, abaixo dos ${pontos(antes)} já pagos: nada a pagar`;
  } else if (combinado.forma === 'm2') {
    const preco = formatarReais(arredondar(Number(combinado.valor) || 0));
    base = `${formatarQuantidade((areaTotal * medido) / 100)} m² medidos − ${formatarQuantidade((areaTotal * antes) / 100)} m² já pagos = `
      + `${formatarQuantidade((areaTotal * (medido - antes)) / 100)} m² × ${preco}`;
  } else {
    base = `${pontos(medido)} medido − ${pontos(antes)} já pago = ${pontos(duasCasas(medido - antes))} de ${formatarReais(total)}`;
  }
  const linha = {
    combinado: combinado.id,
    forma: combinado.forma,
    base,
    valor,
    percentualMedido: medido,
    percentualAntes: antes,
    valorCombinado: total,
  };
  if (combinado.forma === 'm2') linha.areaMedida = duasCasas((areaTotal * medido) / 100);
  return linha;
}

function diaDoMes(mes, dia) {
  const ultimo = ultimoDiaDoMes(mes);
  const pedido = `${mes}-${String(dia).padStart(2, '0')}`;
  return pedido > ultimo ? ultimo : pedido;
}

function ehDiaDePagamento(dia, combinado, opcoes) {
  // Sem dia marcado (null, undefined ou texto vazio) não é "dia 0": vale o padrão de cada periodicidade.
  const semDia = combinado.diaPagamento === null || combinado.diaPagamento === undefined || combinado.diaPagamento === '';
  const marcado = semDia ? NaN : Number(combinado.diaPagamento);
  if (combinado.periodicidade === 'mensal') {
    const alvo = Number.isInteger(marcado) && marcado >= 1 && marcado <= 31 ? marcado : 1;
    return dia === diaDoMes(mesDoDia(dia), alvo);
  }
  if (combinado.periodicidade === 'quinzenal') {
    const primeiro = Number.isInteger(marcado) && marcado >= 1 && marcado <= 31 ? ((marcado - 1) % 15) + 1 : 1;
    const mes = mesDoDia(dia);
    return dia === diaDoMes(mes, primeiro) || dia === diaDoMes(mes, primeiro + 15);
  }
  const padrao = Number.isInteger(opcoes?.diaFechamento) ? opcoes.diaFechamento : DIA_DE_FECHAMENTO_PADRAO;
  const alvo = Number.isInteger(marcado) && marcado >= 0 && marcado <= 6 ? marcado : padrao;
  return diaDaSemana(dia) === alvo;
}

/**
 * Dia em que um combinado passou a valer: o dia em que foi criado ou a primeira presença da pessoa,
 * o que vier antes. Sem nenhum dos dois, null.
 * @param {Combinado} combinado
 * @param {Presenca[]} [presencas]
 * @returns {string|null}
 */
export function inicioDoCombinado(combinado, presencas) {
  const dias = [diaDoInstante(combinado?.criadoEm)];
  for (const presenca of presencas || []) {
    if (vale(presenca) && presenca.pessoa === combinado?.pessoa) dias.push(presenca.dia);
  }
  const validos = dias.filter(ehDia).sort();
  return validos[0] ?? null;
}

/**
 * Dias de pagamento de um combinado fixo dentro de um período.
 * - semanal: diaPagamento é o dia da semana (0 = domingo … 6 = sábado); sem dia marcado, o dia de fechamento da obra;
 * - quinzenal: diaPagamento é o dia do mês da primeira quinzena; a segunda cai 15 dias depois;
 * - mensal: diaPagamento é o dia do mês (em mês curto, vale o último dia).
 * Nenhum dia de pagamento cai antes de o combinado começar a valer (opcoes.inicio).
 * Período sem começo (pessoa que nunca foi paga): conta desde o começo do combinado. Se nem o começo
 * é conhecido, olha só o último ciclo e devolve no máximo um dia.
 * @param {Combinado} combinado
 * @param {Periodo} periodo
 * @param {OpcoesDaFolha & {inicio?: string|null}} [opcoes] inicio: dia em que o combinado passou a valer
 * @returns {string[]}
 */
export function diasDePagamentoFixo(combinado, periodo, opcoes) {
  if (!periodo || !ehDia(periodo.ate)) return [];
  const inicio = ehDia(opcoes?.inicio) ? opcoes.inicio : inicioDoCombinado(combinado);
  const aberto = !ehDia(periodo.de);
  let de = periodo.de;
  let soOUltimo = false;
  if (aberto && inicio) {
    de = inicio;
  } else if (aberto) {
    soOUltimo = true;
    if (combinado.periodicidade === 'mensal') {
      const mesAnterior = somarMeses(mesDoDia(periodo.ate), -1);
      de = somarDias(diaDoMes(mesAnterior, Number(periodo.ate.slice(8, 10))), 1);
    } else {
      de = somarDias(periodo.ate, combinado.periodicidade === 'quinzenal' ? -14 : -6);
    }
  } else if (inicio && inicio > de) {
    de = inicio;
  }
  const dias = [];
  for (let dia = de; dia <= periodo.ate; dia = somarDias(dia, 1)) {
    if (ehDiaDePagamento(dia, combinado, opcoes)) dias.push(dia);
  }
  return soOUltimo ? dias.slice(-1) : dias;
}

const NOME_DO_PERIODO = { semanal: 'por semana', quinzenal: 'por quinzena', mensal: 'por mês' };

/** Fixo: o valor do período, no dia marcado. Dia já pago não entra de novo. */
function linhaDeFixo(combinado, dados, periodo, lancadas, opcoes) {
  const jaLancados = new Set(lancadas.flatMap((l) => l.dias || []));
  const inicio = inicioDoCombinado(combinado, dados.presencas);
  const dias = diasDePagamentoFixo(combinado, periodo, { ...opcoes, inicio }).filter((dia) => !jaLancados.has(dia));
  const valorDoPeriodo = arredondar(Number(combinado.valor) || 0);
  const nome = NOME_DO_PERIODO[combinado.periodicidade] ?? NOME_DO_PERIODO.semanal;
  let base;
  if (dias.length === 0) base = `fixo ${nome}: sem dia de pagamento no período`;
  else if (dias.length === 1) base = `fixo ${nome}: ${formatarReais(valorDoPeriodo)} (dia ${formatarDiaCurto(dias[0])})`;
  else base = `fixo ${nome}: ${dias.length} × ${formatarReais(valorDoPeriodo)} (dias ${dias.map(formatarDiaCurto).join(', ')})`;
  return { combinado: combinado.id, forma: 'fixo', base, valor: valorDoPeriodo * dias.length, dias };
}

/**
 * A pessoa foi removida da obra? Remover é gravar removido: true (e a situação 'removido') no mesmo registro.
 * @param {PessoaDaEquipe|null|undefined} pessoa
 * @returns {boolean}
 */
export function pessoaRemovida(pessoa) {
  return Boolean(pessoa) && (pessoa.removido === true || pessoa.situacao === 'removido');
}

/** Dia em que a pessoa foi removida, ou null se o registro não diz. */
function diaDaRemocao(pessoa) {
  return diaDoInstante(pessoa.removidoEm) || diaDoInstante(pessoa.atualizadoEm);
}

/**
 * Cálculo de uma pessoa no período: uma linha por combinado ativo, menos os vales ainda não descontados.
 * Pessoa removida da obra: o cálculo é o mesmo (o que ficou em aberto continua devido) e sai com o aviso
 * "pessoa removida"; o combinado fixo dela só conta os dias de pagamento até o dia em que ela foi removida.
 * @param {PessoaDaEquipe} pessoa
 * @param {DadosDaFolha} dados
 * @param {{de: string|null, ate: string}} periodo o período DESTA pessoa (periodoDaPessoa): de = dia seguinte ao
 *   último dia pago dela (ou null, desde o começo); ate = dia de fechamento mais recente
 * @param {OpcoesDaFolha} [opcoes]
 * @returns {CalculoDaPessoa}
 */
export function calcularPessoa(pessoa, dados, periodo, opcoes = {}) {
  const base = {
    pessoa: pessoa.id,
    nome: pessoa.nome ?? '',
    funcao: pessoa.funcao ?? '',
    registrado: pessoa.registrado === true,
    calculada: pessoa.registrado !== true,
    removida: pessoaRemovida(pessoa),
    aviso: pessoa.registrado === true ? AVISO_REGISTRADO : (pessoaRemovida(pessoa) ? AVISO_PESSOA_REMOVIDA : null),
    linhas: [],
    bruto: 0,
    valesPendentes: 0,
    vales: 0,
    valesQueSobram: 0,
    valor: 0,
    periodo: { de: ehDia(periodo.de) ? periodo.de : null, ate: periodo.ate },
  };
  if (!base.calculada) return base;

  const lancados = pagamentosLancados(dados.pagamentos, pessoa.id, periodo);
  const combinados = (dados.combinados || []).filter((c) => combinadoAtivo(c) && c.pessoa === pessoa.id);
  // Quem saiu da obra não ganha dia de pagamento fixo depois da saída.
  const saiuEm = base.removida ? diaDaRemocao(pessoa) : null;
  const periodoDoFixo = saiuEm && saiuEm < periodo.ate ? { ...periodo, ate: saiuEm } : periodo;
  let diariaContada = false;
  for (const combinado of combinados) {
    const lancadas = linhasLancadas(lancados, combinado.id);
    if (combinado.forma === 'diaria') {
      // As presenças são da pessoa, não do combinado: só a primeira diária ativa conta os dias.
      if (diariaContada) continue;
      diariaContada = true;
      base.linhas.push(linhaDeDiaria(combinado, dados, periodo, lancadas));
    } else if (combinado.forma === 'empreitada' || combinado.forma === 'm2') {
      base.linhas.push(linhaPorMedicao(combinado, dados, lancadas, opcoes));
    } else if (combinado.forma === 'fixo') {
      base.linhas.push(linhaDeFixo(combinado, dados, periodoDoFixo, lancadas, opcoes));
    }
  }
  base.bruto = base.linhas.reduce((soma, linha) => soma + linha.valor, 0);

  const saldoDosVales = (dados.vales || [])
    .filter((v) => vale(v) && v.pessoa === pessoa.id && (!ehDia(v.dia) || v.dia <= periodo.ate))
    .reduce((soma, v) => soma + saldoDoVale(v), 0);
  const reservado = lancados
    .filter((p) => p.situacao !== 'pago')
    .reduce((soma, p) => soma + (arredondar(Number(p.vales) || 0)), 0);
  base.valesPendentes = Math.max(0, saldoDosVales - reservado);
  base.vales = Math.min(base.bruto, base.valesPendentes);
  base.valesQueSobram = base.valesPendentes - base.vales;
  base.valor = Math.max(0, base.bruto - base.vales);
  return base;
}

/**
 * Folha: o cálculo de cada pessoa ativa da equipe, em ordem de nome.
 * Pessoa removida da obra só entra enquanto tem valor em aberto, com o aviso "pessoa removida"; depois de paga,
 * some da folha. (Para ela aparecer, quem chama precisa ler a equipe com os removidos.)
 * O período é de cada pessoa: passe só { ate } (o dia de fechamento mais recente) e cada uma é calculada
 * do dia seguinte ao último pagamento PAGO dela até esse dia; fechar a semana sem pagar não tira dia de ninguém.
 * Se { de, ate } vier com "de" escrito (um dia, ou null para aberto), esse mesmo período vale para todos:
 * serve para conferir uma semana específica, não para a folha do dia.
 * @param {DadosDaFolha} dados
 * @param {Periodo} periodo
 * @param {OpcoesDaFolha} [opcoes]
 * @returns {{periodo: {de: string|null, ate: string}, porPessoa: boolean, pessoas: CalculoDaPessoa[], total: number, aviso: string}}
 */
export function calcularFolha(dados, periodo, opcoes = {}) {
  if (!periodo || !ehDia(periodo.ate)) throw new Error('a folha precisa do dia final do período');
  const porPessoa = periodo.de === undefined;
  const limpo = { de: ehDia(periodo.de) ? periodo.de : null, ate: periodo.ate };
  const pessoas = (dados.equipe || [])
    .filter((p) => p && p.id)
    .map((pessoa) => calcularPessoa(pessoa, dados, porPessoa ? periodoDaPessoa(pessoa.id, dados.pagamentos, periodo.ate) : limpo, opcoes))
    .filter((calculo) => !calculo.removida || (calculo.calculada && calculo.bruto > 0))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.pessoa.localeCompare(b.pessoa));
  return {
    periodo: limpo,
    porPessoa,
    pessoas,
    total: pessoas.reduce((soma, p) => soma + p.valor, 0),
    aviso: AVISO_PAGAR_PESSOAS,
  };
}

/**
 * Folha de hoje, como a seção da equipe e a remessa precisam: até o dia de fechamento mais recente pelo
 * calendário (hoje, se hoje é o dia de fechamento da obra) e com o período de cada pessoa.
 * @param {DadosDaFolha & {obra?: {diaFechamento?: number}}} dados
 * @param {string} hoje
 * @param {OpcoesDaFolha} [opcoes]
 */
export function folhaDeHoje(dados, hoje, opcoes = {}) {
  const diaFechamento = Number.isInteger(opcoes.diaFechamento) ? opcoes.diaFechamento : dados?.obra?.diaFechamento;
  return calcularFolha(dados, { ate: ultimoDiaDeFechamento(hoje, diaFechamento) }, { ...opcoes, diaFechamento });
}

/**
 * Documento de pagamento "a pagar" a partir do cálculo de uma pessoa.
 * @param {CalculoDaPessoa} calculo
 * @param {{obra: string, periodo: Periodo, novoId: () => string, agora?: string}} opcoes
 * @returns {Pagamento}
 */
export function montarPagamento(calculo, opcoes) {
  return {
    id: opcoes.novoId(),
    obra: opcoes.obra,
    pessoa: calculo.pessoa,
    periodo: { de: opcoes.periodo.de ?? null, ate: opcoes.periodo.ate },
    linhas: calculo.linhas.map((linha) => ({ ...linha })),
    bruto: calculo.bruto,
    vales: calculo.vales,
    valor: calculo.valor,
    situacao: 'a-pagar',
    comprovante: null,
    recebimentoConfirmado: false,
    pagoEm: null,
    nota: null,
    criadoEm: opcoes.agora ?? null,
  };
}

/**
 * Pagamentos "a pagar" da folha: um por pessoa calculada que tem algo devido no período
 * (inclusive quando o vale cobre tudo e o valor a pagar é zero). Cada um leva o período da própria pessoa.
 * @param {ReturnType<typeof calcularFolha>} folha
 * @param {{obra: string, novoId: () => string, agora?: string}} opcoes
 * @returns {Pagamento[]}
 */
export function montarPagamentos(folha, opcoes) {
  return folha.pessoas
    .filter((p) => p.calculada && p.bruto > 0)
    .map((p) => montarPagamento(p, { ...opcoes, periodo: p.periodo ?? folha.periodo }));
}

/**
 * Marca um pagamento como pago e devolve o que muda junto:
 * - nos combinados por empreitada e por m², o percentual pago passa a ser o percentual medido
 *   (e nunca volta para trás);
 * - os vales da pessoa recebem o desconto, do mais antigo para o mais novo, uma vez só.
 * Marcar de novo um pagamento já pago não muda nada.
 * Ao marcar "pago" dá para anexar a nota fiscal de serviço de quem recebeu (opcoes.nota: número, valor, arquivo).
 * @param {{pagamento: Pagamento, combinados?: Combinado[], vales?: Vale[]}} dados
 * @param {{agora: string, comprovante?: string|null, nota?: {numero?: string, valor?: number, arquivo?: string|null}|null}} opcoes
 * @returns {{pagamento: Pagamento, combinados: Combinado[], vales: Vale[]}} combinados e vales: só os que mudaram
 */
export function marcarPago(dados, opcoes) {
  const { pagamento } = dados;
  if (pagamento.situacao === 'pago') return { pagamento: { ...pagamento }, combinados: [], vales: [] };

  const combinados = [];
  for (const linha of pagamento.linhas || []) {
    if (linha.forma !== 'empreitada' && linha.forma !== 'm2') continue;
    const combinado = (dados.combinados || []).find((c) => c.id === linha.combinado);
    if (!combinado) continue;
    const novo = Math.max(limitarPercentual(combinado.percentualPago ?? 0), limitarPercentual(linha.percentualMedido ?? 0));
    if (novo !== combinado.percentualPago) combinados.push({ ...combinado, percentualPago: novo, atualizadoEm: opcoes.agora });
  }

  const vales = [];
  let aDescontar = arredondar(Number(pagamento.vales) || 0);
  const daPessoa = (dados.vales || [])
    .filter((v) => vale(v) && v.pessoa === pagamento.pessoa && saldoDoVale(v) > 0
      && (!ehDia(v.dia) || !ehDia(pagamento.periodo?.ate) || v.dia <= pagamento.periodo.ate))
    .sort((a, b) => String(a.dia ?? '').localeCompare(String(b.dia ?? '')) || String(a.id).localeCompare(String(b.id)));
  for (const valeDado of daPessoa) {
    if (aDescontar <= 0) break;
    const parte = Math.min(saldoDoVale(valeDado), aDescontar);
    aDescontar -= parte;
    vales.push({ ...valeDado, descontado: arredondar(Number(valeDado.descontado) || 0) + parte, atualizadoEm: opcoes.agora });
  }

  return {
    pagamento: {
      ...pagamento,
      situacao: 'pago',
      pagoEm: opcoes.agora,
      comprovante: opcoes.comprovante ?? pagamento.comprovante ?? null,
      nota: notaDeServico(opcoes.nota) ?? pagamento.nota ?? null,
      atualizadoEm: opcoes.agora,
    },
    combinados,
    vales,
  };
}

/**
 * Nota fiscal de serviço de quem recebeu, no formato do pagamento: { numero, valor (centavos), arquivo }.
 * Sem número, sem valor e sem arquivo, não há nota: null.
 * @param {{numero?: string, valor?: number, arquivo?: string|null}|null|undefined} nota
 * @returns {{numero: string, valor: number|null, arquivo: string|null}|null}
 */
export function notaDeServico(nota) {
  if (!nota || typeof nota !== 'object') return null;
  const numero = String(nota.numero ?? '').trim();
  const valor = typeof nota.valor === 'number' && Number.isFinite(nota.valor) && nota.valor >= 0 ? arredondar(nota.valor) : null;
  const arquivo = typeof nota.arquivo === 'string' && nota.arquivo ? nota.arquivo : null;
  if (!numero && valor === null && !arquivo) return null;
  return { numero, valor, arquivo };
}

/**
 * Anexa (ou troca) a nota fiscal de serviço em um pagamento já pago. Não mexe em valor nem em recibo.
 * @param {Pagamento} pagamento
 * @param {{numero?: string, valor?: number, arquivo?: string|null}} nota
 * @param {{agora: string}} opcoes
 * @returns {Pagamento}
 */
export function anexarNotaDeServico(pagamento, nota, opcoes) {
  if (pagamento.situacao !== 'pago') throw new Error('só pagamento já pago pode receber a nota de serviço');
  const pronta = notaDeServico(nota);
  if (!pronta) throw new Error('a nota de serviço precisa de número, valor ou arquivo');
  return { ...pagamento, nota: pronta, atualizadoEm: opcoes.agora };
}

/**
 * A pessoa confirmou que recebeu: o pagamento passa a ser "com recibo".
 * @param {Pagamento} pagamento
 * @param {{agora: string}} opcoes
 * @returns {Pagamento}
 */
export function confirmarRecebimento(pagamento, opcoes) {
  if (pagamento.situacao !== 'pago') throw new Error('só pagamento já pago pode ter o recebimento confirmado');
  return { ...pagamento, recebimentoConfirmado: true, atualizadoEm: opcoes.agora };
}

/**
 * 'com-recibo': pago e a pessoa confirmou; 'sem-recibo': pago e ainda não confirmado; null: ainda não pago.
 * @param {Pagamento} pagamento
 * @returns {'com-recibo'|'sem-recibo'|null}
 */
export function situacaoDoRecibo(pagamento) {
  if (!pagamento || pagamento.situacao !== 'pago') return null;
  return pagamento.recebimentoConfirmado === true ? 'com-recibo' : 'sem-recibo';
}

/**
 * Linhas da remessa: quem recebe, quanto, o cálculo e a chave Pix de cada um.
 * A chave Pix só pode ir para a tela de remessa, e só para quem tem essa permissão.
 * @param {ReturnType<typeof calcularFolha>} folha
 * @param {PessoaDaEquipe[]} equipe
 * @returns {Array<{pessoa: string, nome: string, funcao: string, valor: number, bruto: number, vales: number,
 *   calculo: string[], pix: string, removida: boolean, aviso: string}>}
 *   aviso: 'pessoa removida' para quem saiu da obra e ainda tem valor em aberto; senão, vazio
 */
export function linhasDaRemessa(folha, equipe) {
  const pessoas = new Map((equipe || []).map((p) => [p.id, p]));
  return folha.pessoas
    .filter((p) => p.calculada && p.bruto > 0)
    .map((p) => ({
      pessoa: p.pessoa,
      nome: p.nome,
      funcao: p.funcao,
      valor: p.valor,
      bruto: p.bruto,
      vales: p.vales,
      calculo: [
        ...p.linhas.filter((l) => l.valor > 0).map((l) => `${l.base} = ${formatarReais(l.valor)}`),
        ...(p.vales > 0 ? [`vale descontado: -${formatarReais(p.vales)}`] : []),
        ...(p.valesQueSobram > 0 ? [`vale que fica para o próximo pagamento: ${formatarReais(p.valesQueSobram)}`] : []),
      ],
      pix: pessoas.get(p.pessoa)?.pix ?? '',
      removida: p.removida === true,
      aviso: p.removida === true ? AVISO_PESSOA_REMOVIDA : '',
    }));
}

/**
 * Id da presença: a pessoa mais o dia, só com letras e dígitos. Como o id é sempre o mesmo para
 * a mesma pessoa no mesmo dia, gravar de novo troca o registro em vez de criar outro.
 * @param {string} pessoa id em `equipe`
 * @param {string} dia 'AAAA-MM-DD'
 * @returns {string}
 */
export function idDaPresenca(pessoa, dia) {
  return `${pessoa}${dia}`.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Marca o "cheguei" de uma pessoa em um dia. Só existe uma presença por pessoa e por dia:
 * marcar de novo troca a fração (dia inteiro ou meio dia). O id vem de idDaPresenca.
 * @param {Presenca[]} presencas
 * @param {{obra: string, pessoa: string, dia: string, fracao: 1|0.5, marcadoPor: string, agora?: string}} dados
 * @returns {Presenca} a presença nova ou a existente atualizada
 */
export function marcarPresenca(presencas, dados) {
  if (!ehDia(dados.dia)) throw new Error('dia inválido');
  const fracao = Number(dados.fracao) === 0.5 ? 0.5 : 1;
  const existente = (presencas || []).find((p) => vale(p) && p.pessoa === dados.pessoa && p.dia === dados.dia);
  if (existente) return { ...existente, fracao, marcadoPor: dados.marcadoPor, atualizadoEm: dados.agora ?? existente.atualizadoEm };
  return {
    id: idDaPresenca(dados.pessoa, dados.dia),
    obra: dados.obra,
    pessoa: dados.pessoa,
    dia: dados.dia,
    fracao,
    marcadoPor: dados.marcadoPor,
    criadoEm: dados.agora ?? null,
  };
}
