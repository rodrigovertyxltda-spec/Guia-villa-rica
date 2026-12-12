// A figura do material: o quadrinho arredondado com o desenho (js/desenhos-de-material.js) que o mapa
// (js/nucleo/imagem-do-material.js) escolhe para o item. Decorativa (aria-hidden): o nome do item está no texto ao lado.
// Estilo em css/materiais.css.

import { cru } from './ui.js';
import { DESENHOS_DE_MATERIAL } from './desenhos-de-material.js';
import { imagemDoMaterial, DESENHO_PADRAO } from './nucleo/imagem-do-material.js';

const ATRIBUTOS = 'viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"';

/** Só o desenho, pelo nome (o mostruário usa). */
export function desenhoDeMaterial(id, grande = false) {
  const chave = Object.hasOwn(DESENHOS_DE_MATERIAL, id) ? id : DESENHO_PADRAO;
  const { cat, svg } = DESENHOS_DE_MATERIAL[chave];
  return cru(`<span class="mf-quadro mf-${cat}${grande ? ' mf-grande' : ''}" data-mf="${chave}" aria-hidden="true"><svg class="mf" ${ATRIBUTOS}>${svg}</svg></span>`);
}

/**
 * A figura de um material do catálogo, item da obra, linha do pedido ou produto da loja.
 * @param {object|string} material
 * @param {{grande?: boolean}} [o] grande: 96 px (detalhe do item); o padrão é 48 px (linhas de lista)
 */
export function figuraDoMaterial(material, o = {}) {
  return desenhoDeMaterial(imagemDoMaterial(material), Boolean(o.grande));
}
