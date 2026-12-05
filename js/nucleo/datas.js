// Dias ('AAAA-MM-DD'), meses ('AAAA-MM'), períodos ({de, ate}) e a semana de fechamento.
// As contas de calendário são feitas em UTC para não depender do fuso do aparelho.

/** @typedef {{de: string|null, ate: string}} Periodo  de e ate entram no período; de nulo = desde o início */

const UM_DIA = 86400000;
const FORMATO_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORMATO_MES = /^(\d{4})-(\d{2})$/;

export const NOMES_DOS_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const NOMES_DOS_MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
/** Dia de fechamento padrão: sexta. */
export const DIA_DE_FECHAMENTO_PADRAO = 5;

const dois = (n) => String(n).padStart(2, '0');

function paraUtc(dia) {
  const partes = FORMATO_DIA.exec(dia);
  if (!partes) throw new Error(`dia inválido: ${String(dia)}`);
  return Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]));
}

function deUtc(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}`;
}

/**
 * Diz se o texto é um dia que existe no calendário ('2026-02-30' não é).
 * @param {unknown} texto
 * @returns {boolean}
 */
export function ehDia(texto) {
  if (typeof texto !== 'string' || !FORMATO_DIA.test(texto)) return false;
  return deUtc(paraUtc(texto)) === texto;
}

/**
 * @param {unknown} texto
 * @returns {boolean}
 */
export function ehMes(texto) {
  if (typeof texto !== 'string') return false;
  const partes = FORMATO_MES.exec(texto);
  return Boolean(partes) && Number(partes[2]) >= 1 && Number(partes[2]) <= 12;
}

/**
 * Dia do calendário do aparelho para um objeto Date.
 * @param {Date} data
 * @returns {string}
 */
export function diaLocal(data) {
  return `${data.getFullYear()}-${dois(data.getMonth() + 1)}-${dois(data.getDate())}`;
}

/**
 * Dia do calendário do aparelho para um instante ISO. Se já vier um dia, devolve o mesmo.
 * Devolve null se não der para ler.
 * @param {string|null|undefined} instante
 * @returns {string|null}
 */
export function diaDoInstante(instante) {
  if (typeof instante !== 'string' || instante === '') return null;
  if (ehDia(instante)) return instante;
  const data = new Date(instante);
  return Number.isNaN(data.getTime()) ? null : diaLocal(data);
}

/**
 * @param {string} dia
 * @param {number} quantos pode ser negativo
 * @returns {string}
 */
export function somarDias(dia, quantos) {
  return deUtc(paraUtc(dia) + Math.round(quantos) * UM_DIA);
}

/**
 * Quantos dias vão de um dia ao outro (diasEntre('2026-12-01', '2026-12-05') → 4).
 * @param {string} de
 * @param {string} ate
 * @returns {number}
 */
export function diasEntre(de, ate) {
  return Math.round((paraUtc(ate) - paraUtc(de)) / UM_DIA);
}

/**
 * 0 = domingo … 6 = sábado.
 * @param {string} dia
 * @returns {number}
 */
export function diaDaSemana(dia) {
  return new Date(paraUtc(dia)).getUTCDay();
}

/**
 * @param {string} dia
 * @returns {string} 'AAAA-MM'
 */
export function mesDoDia(dia) {
  if (!ehDia(dia)) throw new Error(`dia inválido: ${String(dia)}`);
  return dia.slice(0, 7);
}

/**
 * Mês de um instante ISO ou de um dia. Devolve null se não der para ler.
 * @param {string|null|undefined} instante
 * @returns {string|null}
 */
export function mesDoInstante(instante) {
  const dia = diaDoInstante(instante);
  return dia ? dia.slice(0, 7) : null;
}

/**
 * @param {string} mes 'AAAA-MM'
 * @param {number} quantos pode ser negativo
 * @returns {string}
 */
export function somarMeses(mes, quantos) {
  if (!ehMes(mes)) throw new Error(`mês inválido: ${String(mes)}`);
  const [ano, numero] = mes.split('-').map(Number);
  const total = ano * 12 + (numero - 1) + Math.round(quantos);
  return `${Math.floor(total / 12)}-${dois((total % 12 + 12) % 12 + 1)}`;
}

/**
 * @param {string} mes
 * @returns {string} último dia do mês
 */
export function ultimoDiaDoMes(mes) {
  return somarDias(`${somarMeses(mes, 1)}-01`, -1);
}

/**
 * @param {string} mes
 * @returns {Periodo} do dia 1 ao último dia
 */
export function periodoDoMes(mes) {
  if (!ehMes(mes)) throw new Error(`mês inválido: ${String(mes)}`);
  return { de: `${mes}-01`, ate: ultimoDiaDoMes(mes) };
}

/**
 * Diz se o dia cai no período, contando as duas pontas. Ponta nula fica aberta.
 * @param {string|null|undefined} dia
 * @param {{de?: string|null, ate?: string|null}} periodo
 * @returns {boolean}
 */
export function noPeriodo(dia, periodo) {
  if (!ehDia(dia) || !periodo) return false;
  if (periodo.de && dia < periodo.de) return false;
  if (periodo.ate && dia > periodo.ate) return false;
  return true;
}

/**
 * Lista os dias de um período fechado nas duas pontas.
 * @param {{de: string, ate: string}} periodo
 * @returns {string[]}
 */
export function diasDoPeriodo(periodo) {
  const dias = [];
  if (!periodo || !ehDia(periodo.de) || !ehDia(periodo.ate)) return dias;
  for (let dia = periodo.de; dia <= periodo.ate; dia = somarDias(dia, 1)) dias.push(dia);
  return dias;
}

function diaDaSemanaValido(numero) {
  const n = Number(numero);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : DIA_DE_FECHAMENTO_PADRAO;
}

/**
 * Primeiro dia igual ou depois do dia dado que cai no dia da semana pedido.
 * @param {string} dia
 * @param {number} semana 0 = domingo … 6 = sábado
 * @returns {string}
 */
export function proximoDiaDaSemana(dia, semana) {
  const alvo = diaDaSemanaValido(semana);
  return somarDias(dia, (alvo - diaDaSemana(dia) + 7) % 7);
}

/**
 * Último dia igual ou antes do dia dado que cai no dia da semana pedido.
 * @param {string} dia
 * @param {number} semana
 * @returns {string}
 */
export function diaDaSemanaAnterior(dia, semana) {
  const alvo = diaDaSemanaValido(semana);
  return somarDias(dia, -((diaDaSemana(dia) - alvo + 7) % 7));
}

/**
 * Semana de fechamento de um dia: termina no próximo dia de fechamento da obra
 * (o próprio dia, se ele for o de fechamento) e começa seis dias antes.
 * Com fechamento na sexta, a semana vai de sábado a sexta.
 * @param {string} dia
 * @param {number} [diaFechamento] 0 = domingo … 5 = sexta (padrão)
 * @returns {{de: string, ate: string}}
 */
export function semanaDeFechamento(dia, diaFechamento = DIA_DE_FECHAMENTO_PADRAO) {
  const ate = proximoDiaDaSemana(dia, diaFechamento);
  return { de: somarDias(ate, -6), ate };
}

/**
 * Semana que vem logo depois de um período: os sete dias seguintes ao fim dele.
 * @param {{ate: string}} periodo
 * @returns {{de: string, ate: string}}
 */
export function semanaSeguinte(periodo) {
  return { de: somarDias(periodo.ate, 1), ate: somarDias(periodo.ate, 7) };
}

/**
 * Horas entre dois instantes ISO (pode dar número quebrado). NaN se não der para ler.
 * @param {string} de
 * @param {string} ate
 * @returns {number}
 */
export function horasEntre(de, ate) {
  if (typeof de !== 'string' || typeof ate !== 'string' || de === '' || ate === '') return NaN;
  return (new Date(ate).getTime() - new Date(de).getTime()) / 3600000;
}

/**
 * '05/12/2026'. Devolve '' se não for um dia.
 * @param {string|null|undefined} dia
 * @returns {string}
 */
export function formatarDia(dia) {
  if (!ehDia(dia)) return '';
  const [ano, mes, d] = dia.split('-');
  return `${d}/${mes}/${ano}`;
}

/**
 * '05/12'.
 * @param {string|null|undefined} dia
 * @returns {string}
 */
export function formatarDiaCurto(dia) {
  return formatarDia(dia).slice(0, 5);
}

/**
 * 'dezembro de 2026'. Devolve '' se não for um mês.
 * @param {string|null|undefined} mes
 * @returns {string}
 */
export function formatarMes(mes) {
  if (!ehMes(mes)) return '';
  const [ano, numero] = mes.split('-');
  return `${NOMES_DOS_MESES[Number(numero) - 1]} de ${ano}`;
}

/**
 * '12/2026', para planilha.
 * @param {string|null|undefined} mes
 * @returns {string}
 */
export function formatarMesCurto(mes) {
  if (!ehMes(mes)) return '';
  const [ano, numero] = mes.split('-');
  return `${numero}/${ano}`;
}

/**
 * '28/11 a 04/12/2026'. Sem começo: 'até 04/12/2026'.
 * @param {{de?: string|null, ate: string}} periodo
 * @returns {string}
 */
export function formatarPeriodo(periodo) {
  if (!periodo || !ehDia(periodo.ate)) return '';
  if (!ehDia(periodo.de)) return `até ${formatarDia(periodo.ate)}`;
  const inicio = periodo.de.slice(0, 4) === periodo.ate.slice(0, 4) ? formatarDiaCurto(periodo.de) : formatarDia(periodo.de);
  return `${inicio} a ${formatarDia(periodo.ate)}`;
}
