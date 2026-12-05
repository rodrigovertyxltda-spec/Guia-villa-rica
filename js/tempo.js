// Relógio único do app: toda leitura de data e hora passa por aqui, no fuso do aparelho.
// Dia e mês são sempre texto local ('AAAA-MM-DD' e 'AAAA-MM'); instante é ISO completo.
// As regras de js/nucleo não leem o relógio: recebem `hoje` e `agora` de quem chama, vindos daqui.
//
// Nos testes o relógio é acertado de dois jeitos:
// - antes de a página abrir: window.GOI_RELOGIO = '2026-12-04T22:00:00' (um addInitScript do teste);
// - com a página aberta: (await import('./js/tempo.js')).fixar('2026-12-04T22:00:00').
// Acertado, o relógio continua andando a partir daquele instante. Com { parado: true }, fica parado.

import { diaLocal as diaDaData, mesDoDia } from './nucleo/datas.js';

let deslocamento = 0;
let parado = null;

function lerInstante(instante) {
  if (instante === null || instante === undefined || instante === '') return null;
  const ms = instante instanceof Date ? instante.getTime() : new Date(instante).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Acerta o relógio do app (só para teste e demonstração). Sem instante, volta ao relógio do aparelho.
 * @param {string|number|Date|null} [instante] texto sem fuso vale no fuso do aparelho ('2026-12-04T22:00:00')
 * @param {{parado?: boolean}} [opcoes] parado: o relógio não anda mais
 * @returns {boolean} false se o instante não foi entendido (nada muda)
 */
export function fixar(instante, opcoes = {}) {
  const ms = lerInstante(instante);
  if (ms === null) {
    if (instante === null || instante === undefined || instante === '') {
      deslocamento = 0;
      parado = null;
      return true;
    }
    return false;
  }
  if (opcoes.parado === true) {
    parado = ms;
    deslocamento = 0;
  } else {
    parado = null;
    deslocamento = ms - Date.now();
  }
  return true;
}

/** true quando o relógio foi acertado por fixar() ou por window.GOI_RELOGIO. */
export function acertado() {
  return parado !== null || deslocamento !== 0;
}

/** Agora, em milissegundos (como Date.now()). */
export function milissegundos() {
  return parado !== null ? parado : Date.now() + deslocamento;
}

/** Agora, como objeto Date. */
export function data() {
  return new Date(milissegundos());
}

/** Agora, como instante ISO completo ('2026-12-05T01:00:00.000Z'). */
export function agora() {
  return data().toISOString();
}

/** O dia de hoje no fuso do aparelho: 'AAAA-MM-DD'. Com um instante, o dia local dele. */
export function diaLocal(instante) {
  if (typeof instante === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(instante)) return instante;
  const ms = lerInstante(instante);
  return diaDaData(ms === null ? data() : new Date(ms));
}

/** O mês de hoje no fuso do aparelho: 'AAAA-MM'. Com um instante, o mês local dele. */
export function mesLocal(instante) {
  return mesDoDia(diaLocal(instante));
}

/** Hora local de agora: { hora: 0–23, minuto: 0–59, diaDaSemana: 0 (domingo) – 6 }. */
export function horaLocal(instante) {
  const ms = lerInstante(instante);
  const d = ms === null ? data() : new Date(ms);
  return { hora: d.getHours(), minuto: d.getMinutes(), diaDaSemana: d.getDay() };
}

try {
  if (typeof globalThis.GOI_RELOGIO === 'string' || typeof globalThis.GOI_RELOGIO === 'number') fixar(globalThis.GOI_RELOGIO);
} catch { /* sem acerto: vale o relógio do aparelho */ }
