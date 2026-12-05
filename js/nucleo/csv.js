// Montagem de planilha em texto (CSV) para abrir em programa de planilha em português:
// separador ponto e vírgula, vírgula decimal, campos escapados.

import { valorParaCsv, quantidadeParaCsv } from './dinheiro.js';

/** Marca de UTF-8 no começo do arquivo, para os acentos abrirem certos. */
export const BOM = '﻿';
export const SEPARADOR = ';';
export const FIM_DE_LINHA = '\r\n';

/** @typedef {{cru: string}} CelulaNumerica */
/** @typedef {string|number|null|undefined|CelulaNumerica} Celula */

/**
 * Célula com valor em dinheiro: 123456 → 1234,56.
 * @param {number|null|undefined} centavos
 * @returns {CelulaNumerica}
 */
export function dinheiro(centavos) {
  return { cru: valorParaCsv(centavos) };
}

/**
 * Célula com quantidade ou percentual: 2.5 → 2,5.
 * @param {number|null|undefined} valor
 * @param {number} [casas]
 * @returns {CelulaNumerica}
 */
export function numero(valor, casas = 2) {
  return { cru: quantidadeParaCsv(valor, casas) };
}

function entreAspas(texto) {
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/**
 * Escapa uma célula. Texto que começa com =, +, -, @, tabulação ou retorno ganha um
 * apóstrofo na frente, para o programa de planilha não tratar como fórmula.
 * Células feitas por dinheiro() e numero() passam como número.
 * @param {Celula} celula
 * @returns {string}
 */
export function campo(celula) {
  if (celula === null || celula === undefined) return '';
  if (typeof celula === 'object') return entreAspas(String(celula.cru ?? ''));
  let texto = String(celula);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return entreAspas(texto);
}

/**
 * @param {Celula[]} celulas
 * @returns {string}
 */
export function linha(celulas) {
  return (celulas || []).map(campo).join(SEPARADOR);
}

/**
 * Junta as linhas em um texto CSV.
 * @param {Celula[][]} linhas
 * @param {{bom?: boolean}} [opcoes] bom: põe a marca de UTF-8 no começo (padrão: sim)
 * @returns {string}
 */
export function montarCsv(linhas, opcoes = {}) {
  const texto = (linhas || []).map(linha).join(FIM_DE_LINHA) + FIM_DE_LINHA;
  return opcoes.bom === false ? texto : BOM + texto;
}

/**
 * Lê um texto CSV feito por montarCsv de volta em linhas de células (texto puro).
 * Serve para conferir o que foi exportado.
 * @param {string} texto
 * @returns {string[][]}
 */
export function lerCsv(texto) {
  const linhas = [];
  let atual = [];
  let celula = '';
  let dentro = false;
  const entrada = String(texto ?? '').replace(/^﻿/, '');
  for (let i = 0; i < entrada.length; i += 1) {
    const c = entrada[i];
    if (dentro) {
      if (c === '"' && entrada[i + 1] === '"') { celula += '"'; i += 1; }
      else if (c === '"') dentro = false;
      else celula += c;
    } else if (c === '"') dentro = true;
    else if (c === SEPARADOR) { atual.push(celula); celula = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && entrada[i + 1] === '\n') i += 1;
      atual.push(celula);
      linhas.push(atual);
      atual = [];
      celula = '';
    } else celula += c;
  }
  if (celula !== '' || atual.length > 0) { atual.push(celula); linhas.push(atual); }
  return linhas;
}
