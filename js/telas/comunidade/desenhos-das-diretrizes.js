// Comunidade: os desenhos das diretrizes (desenho, seção 3.17: sete cartões, um desenho cada, no traço dos ícones) e os
// quatro da conferência de foto (seção 3.5: número da casa ou placa da rua, placa de carro, menor de idade, documento).
// SVG em linha, decorativo (aria-hidden: o texto do cartão diz tudo). As cores vêm só das variáveis de css/base.css,
// pelas classes "dd-*" de css/comunidade.css, e mudam sozinhas com o tema claro e o escuro.

import { cru } from '../../ui.js';

const FUNDO = '<rect class="dd-fundo" x="2" y="2" width="92" height="60" rx="10"/>';

// Peças que se repetem.
const balao = (x, y, l, a) => `<path class="dd-cheio dd-linha" d="M${x + 5} ${y}h${l - 10}a5 5 0 0 1 5 5v${a - 10}a5 5 0 0 1-5 5H${x + 18}l-7 6v-6h-6a5 5 0 0 1-5-5V${y + 5}a5 5 0 0 1 5-5z"/>`
  + `<circle class="dd-claro" cx="${x + l / 2 - 7}" cy="${y + a / 2}" r="2.2"/><circle class="dd-claro" cx="${x + l / 2}" cy="${y + a / 2}" r="2.2"/><circle class="dd-claro" cx="${x + l / 2 + 7}" cy="${y + a / 2}" r="2.2"/>`;
const risco = (x1, y1, x2, y2) => `<path class="dd-risco" d="M${x1} ${y1}L${x2} ${y2}"/>`;
const certo = (x, y) => `<path class="dd-ok" d="M${x} ${y}l4 4 8-9"/>`;
const capacete = (cx, cy) => `<circle class="dd-claro dd-linha" cx="${cx}" cy="${cy}" r="9"/>`
  + `<path class="dd-cheio dd-linha" d="M${cx - 10} ${cy - 2}a10 10 0 0 1 20 0z"/><path class="dd-linha" d="M${cx - 12} ${cy - 2}h24"/>`
  + `<path class="dd-linha" d="M${cx - 4} ${cy + 4}q4 3 8 0"/>`;

/** As sete diretrizes, na ordem dos cartões (1 a 7). */
const DAS_DIRETRIZES = Object.freeze({
  // 1. Endereço não: o pino da cidade pode; a placa do número da casa, não.
  endereco: `${FUNDO}<path class="dd-cheio dd-linha" d="M22 50c-8-10-10-14-10-19a10 10 0 0 1 20 0c0 5-2 9-10 19z"/><circle class="dd-claro" cx="22" cy="31" r="3.5"/>${certo(16, 53)}`
    + '<path class="dd-claro dd-linha" d="M42 30L60 16l18 14v24H42z"/><rect class="dd-linha" x="55" y="40" width="10" height="14" rx="1"/>'
    + `<rect class="dd-cheio dd-linha" x="45" y="33" width="8" height="5" rx="1"/>${risco(42, 30, 56, 42)}${risco(56, 30, 42, 42)}`,
  // 2. Menor de idade não aparece: a criança na moldura, com o círculo cortado.
  menor: `${FUNDO}<rect class="dd-claro dd-linha" x="30" y="10" width="36" height="44" rx="4"/><circle class="dd-cheio" cx="48" cy="27" r="5.5"/>`
    + `<path class="dd-cheio" d="M40 45c0-6 3.5-10 8-10s8 4 8 10z"/><circle class="dd-risco" cx="48" cy="32" r="18"/>${risco(35, 45, 61, 19)}`,
  // 3. Contato fica aqui dentro: o balão do espaço pode; o celular com o número, não.
  contato: `${FUNDO}${balao(8, 16, 40, 26)}${certo(20, 50)}`
    + '<rect class="dd-claro dd-linha" x="62" y="12" width="20" height="38" rx="4"/><path class="dd-linha" d="M67 20h10"/>'
    + '<circle class="dd-tinta" cx="67" cy="28" r="1.6"/><circle class="dd-tinta" cx="72" cy="28" r="1.6"/><circle class="dd-tinta" cx="77" cy="28" r="1.6"/>'
    + '<circle class="dd-tinta" cx="67" cy="34" r="1.6"/><circle class="dd-tinta" cx="72" cy="34" r="1.6"/><circle class="dd-tinta" cx="77" cy="34" r="1.6"/>'
    + `<circle class="dd-tinta" cx="72" cy="40" r="1.6"/>${risco(58, 52, 86, 10)}`,
  // 4. Cliente e colega com respeito: dois capacetes sorrindo, lado a lado.
  respeito: `${FUNDO}${capacete(32, 38)}${capacete(64, 38)}`
    + '<path class="dd-cheio" d="M48 25c-6-4-8-7-6-10 2-2 5-1 6 1 1-2 4-3 6-1 2 3 0 6-6 10z"/>',
  // 5. Preço de ninguém se julga: a etiqueta riscada; o valor se combina na conversa.
  preco: `${FUNDO}<path class="dd-claro dd-linha" d="M10 30l12-12h24v24H22z"/><circle class="dd-linha" cx="20" cy="30" r="2.5"/>`
    + `<path class="dd-linha" d="M28 26h12M28 34h8"/>${risco(8, 46, 48, 14)}${balao(54, 18, 34, 24)}${certo(64, 50)}`,
  // 6. Gambiarra perigosa não é dica: a placa de cuidado com o raio.
  gambiarra: `${FUNDO}<path class="dd-alerta dd-linha" d="M48 9l29 45H19z"/>`
    + '<path class="dd-claro dd-linha" d="M51 20l-9 15h7l-4 13 11-18h-7z"/>',
  // 7. Aqui não tem propaganda: o megafone riscado.
  propaganda: `${FUNDO}<path class="dd-claro dd-linha" d="M26 27l28-12v34L26 37z"/><rect class="dd-cheio dd-linha" x="16" y="26" width="10" height="12" rx="2"/>`
    + `<path class="dd-linha" d="M24 38l4 10h6l-3-9"/><path class="dd-linha" d="M60 24q4 8 0 16M67 19q7 13 0 26"/>${risco(12, 54, 78, 10)}`,
});

/** Os quatro da conferência de foto: o que pode aparecer e precisa de borrar. */
const DA_CONFERENCIA = Object.freeze({
  // Número da casa ou placa da rua.
  numero: `${FUNDO}<path class="dd-claro dd-linha" d="M14 30l20-15 20 15v24H14z"/><rect class="dd-linha" x="28" y="40" width="10" height="14" rx="1"/>`
    + '<rect class="dd-cheio dd-linha" x="18" y="32" width="12" height="7" rx="1.5"/>'
    + '<path class="dd-linha" d="M72 54V24"/><rect class="dd-cheio dd-linha" x="60" y="13" width="26" height="11" rx="2"/><path class="dd-claro-traco" d="M65 18.5h16"/>',
  // Placa de carro ou moto.
  carro: `${FUNDO}<path class="dd-claro dd-linha" d="M14 44V34l8-12h52l8 12v10z"/><path class="dd-linha" d="M26 25h44l5 9H21z"/>`
    + '<circle class="dd-tinta" cx="27" cy="47" r="5"/><circle class="dd-tinta" cx="69" cy="47" r="5"/>'
    + '<rect class="dd-cheio dd-linha" x="37" y="36" width="22" height="7" rx="1.5"/>',
  // Menor de idade (criança ou adolescente).
  menor: `${FUNDO}<circle class="dd-claro dd-linha" cx="34" cy="20" r="6"/><path class="dd-claro dd-linha" d="M24 54V38c0-6 4-10 10-10s10 4 10 10v16"/>`
    + '<circle class="dd-cheio dd-linha" cx="60" cy="31" r="4.5"/><path class="dd-cheio dd-linha" d="M53 54V44c0-4 3-7 7-7s7 3 7 7v10"/>',
  // Documento ou papel com nome, telefone ou endereço.
  documento: `${FUNDO}<rect class="dd-claro dd-linha" x="14" y="13" width="68" height="40" rx="4"/>`
    + '<rect class="dd-cheio dd-linha" x="20" y="19" width="16" height="20" rx="2"/><path class="dd-linha" d="M42 23h32M42 30h24M42 37h28M20 46h54"/>',
});

export const NOMES_DAS_DIRETRIZES = Object.freeze(Object.keys(DAS_DIRETRIZES));
export const NOMES_DA_CONFERENCIA = Object.freeze(Object.keys(DA_CONFERENCIA));

function svg(tipo, nome, corpo) {
  return cru(`<svg class="esp-desenho dd" data-dd="${tipo}-${nome}" viewBox="0 0 96 64" width="96" height="64" aria-hidden="true" focusable="false">${corpo}</svg>`);
}

/**
 * O desenho de uma diretriz: pelo número do cartão (1 a 7) ou pelo nome.
 * @param {number|string} qual
 */
export function desenhoDaDiretriz(qual) {
  const nome = typeof qual === 'number' ? NOMES_DAS_DIRETRIZES[qual - 1] : qual;
  if (!Object.hasOwn(DAS_DIRETRIZES, nome)) throw new TypeError(`diretriz sem desenho: ${qual}`);
  return svg('diretriz', nome, DAS_DIRETRIZES[nome]);
}

/**
 * O desenho de um item da conferência de foto.
 * @param {'numero'|'carro'|'menor'|'documento'} nome
 */
export function desenhoDaConferencia(nome) {
  if (!Object.hasOwn(DA_CONFERENCIA, nome)) throw new TypeError(`conferência sem desenho: ${nome}`);
  return svg('conferencia', nome, DA_CONFERENCIA[nome]);
}

/** Os corpos dos desenhos (para o teste de desenho repetido). */
export function corposDosDesenhos() {
  return {
    ...Object.fromEntries(Object.entries(DAS_DIRETRIZES).map(([k, v]) => [`diretriz-${k}`, v])),
    ...Object.fromEntries(Object.entries(DA_CONFERENCIA).map(([k, v]) => [`conferencia-${k}`, v])),
  };
}
