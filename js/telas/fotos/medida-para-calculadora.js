// A medida da foto para a calculadora (js/telas/fotos/medir.js, "Usar na calculadora"): a tela de medir separa o valor
// neste aparelho (chave local goi-medir-para-calculadora) e a calculadora da tela inicial (js/telas/inicio/
// calculadora.js) pega ao abrir e põe no campo certo (js/nucleo/calculadora.js: entradaComMedidaDaFoto). Pequeno de
// propósito: a primeira tela lê sem carregar a tela de medir.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';

/** Chave local (goi-…) do valor separado para a calculadora. */
const CHAVE_DA_CALCULADORA = 'medir-para-calculadora';

/**
 * Separa o valor para a calculadora usar (fica guardado neste aparelho até a calculadora pegar).
 * @param {{tipo: 'area'|'comprimento', valor: number, unidade: string}} valor o que valorParaCalculadora devolveu
 * @returns {boolean}
 */
export function separarParaCalculadora(valor) {
  if (!valor || !['area', 'comprimento'].includes(valor.tipo) || !Number.isFinite(valor.valor) || valor.valor <= 0) return false;
  dados.local.gravar(CHAVE_DA_CALCULADORA, { tipo: valor.tipo, valor: Math.round(valor.valor * 100) / 100, unidade: valor.tipo === 'area' ? 'm²' : 'm', quando: tempo.agora() });
  return true;
}

/**
 * A calculadora chama ao abrir: devolve o valor separado pela tela de medir (e esquece), ou null.
 * @returns {{tipo: 'area'|'comprimento', valor: number, unidade: 'm²'|'m'}|null}
 */
export function tomarValorParaCalculadora() {
  const v = dados.local.ler(CHAVE_DA_CALCULADORA);
  dados.local.apagar(CHAVE_DA_CALCULADORA);
  if (!v || !['area', 'comprimento'].includes(v.tipo) || !Number.isFinite(v.valor) || v.valor <= 0) return null;
  return { tipo: v.tipo, valor: Math.round(v.valor * 100) / 100, unidade: v.tipo === 'area' ? 'm²' : 'm' };
}

/** O valor separado para a calculadora, sem esquecer (para a calculadora mostrar antes de usar). */
export function valorSeparadoParaCalculadora() {
  const v = dados.local.ler(CHAVE_DA_CALCULADORA);
  if (!v || !['area', 'comprimento'].includes(v.tipo) || !Number.isFinite(v.valor) || v.valor <= 0) return null;
  return { tipo: v.tipo, valor: Math.round(v.valor * 100) / 100, unidade: v.tipo === 'area' ? 'm²' : 'm' };
}

