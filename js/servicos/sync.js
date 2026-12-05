// Serviço Sync: sincronização com um servidor criado só para este app.
// NESTA ETAPA ESTÁ DESLIGADA: esta é a interface, com uma implementação que não fala com ninguém.
// A implementação real (contrato GET /status, POST /arquivos, POST /registros, GET /registros?desde=)
// entra em outra etapa, neste mesmo arquivo, mantendo as funções abaixo.
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';

/** false enquanto a implementação real não entra. A tela de Configurações usa para travar o bloco Avançado. */
export const implementada = false;

/**
 * Coleções com dados de pessoas: nunca são enviadas nesta entrega. A regra mora na camada de dados
 * (dados.pendentes() já não traz estas coleções, e dados.receber() recusa); aqui fica o mesmo nome de antes.
 */
export const COLECOES_QUE_NAO_SAEM = dados.COLECOES_DE_PESSOAS;

const CHAVE = 'sync';
const ouvintes = new Set();

function lida() {
  const c = dados.local.ler(CHAVE);
  return c && typeof c === 'object' ? c : {};
}

/**
 * O que está configurado. A chave do servidor nunca é devolvida, só se existe.
 * @returns {{endereco: string, temChave: boolean, ligada: boolean}}
 */
export function configuracao() {
  const c = lida();
  return { endereco: typeof c.endereco === 'string' ? c.endereco : '', temChave: Boolean(c.chave), ligada: false };
}

/** true quando há endereço de servidor e a sincronização está ligada. Nesta etapa: sempre false. */
export function configurada() {
  return false;
}

/**
 * Guarda o endereço e a chave do servidor. O endereço e a chave ficam só neste aparelho e não entram no backup.
 * Nesta etapa não guarda nada e devolve { ok: false, motivo: 'desligada' }.
 */
export async function configurar() {
  return { ok: false, motivo: 'desligada' };
}

/**
 * Situação para mostrar na tela.
 * @returns {Promise<{implementada: boolean, ligada: boolean, pendentes: number, ultimo: null|{quando: string, enviados: number, recebidos: number, erro: string}, texto: string}>}
 */
export async function estado() {
  return { implementada, ligada: false, pendentes: 0, ultimo: null, texto: 'Guardado só neste aparelho.' };
}

/** Testa o endereço configurado (GET /status). Nesta etapa: desligada. */
export async function testar() {
  return { ok: false, motivo: 'desligada' };
}

/** Envia o que falta e recebe o que mudou. Nesta etapa: desligada, não faz nenhuma chamada. */
export async function sincronizar() {
  return { ok: false, motivo: 'desligada', enviados: 0, recebidos: 0 };
}

/** Avisa quando a situação muda (fila, erro, fim de um envio). Devolve a função que cancela. */
export function aoMudar(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}
