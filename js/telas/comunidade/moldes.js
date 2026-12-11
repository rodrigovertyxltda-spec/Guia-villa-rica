// Comunidade: os 6 moldes do meme (desenho, seção 3.4), desenhados aqui, no traço das diretrizes (classes `dd-*` de
// css/comunidade.css: as cores vêm todas dos tokens de css/base.css, e o desenho troca junto com o tema).
//
// O meme de molde não vira imagem: vai como `extra.molde` (o id), com o texto de cima e o de baixo em `extra`, e cada
// tela desenha o molde de novo. Assim o texto passa pelo filtro como texto (nunca queimado numa foto) e nada de fora
// entra no meme. Nenhum molde copia desenho de outro lugar.

import { cru, html } from '../../ui.js';
import { MOLDES as IDS_DOS_MOLDES } from '../../nucleo/comunidade-tipos.js';
import { t } from './textos.js';

const FUNDO = '<rect class="dd-fundo" x="0" y="0" width="120" height="120" rx="10"/>';
const CHAO = '<path class="dd-linha" d="M10 104h100"/>';

/** O corpo de cada molde (grade de 120 por 120). */
const CORPOS = Object.freeze({
  // Betoneira de boca para cima, com cara de quem achou graça.
  betoneira: `${FUNDO}${CHAO}`
    + '<path class="dd-linha" d="M44 76L32 104M76 76l12 28M26 104h12M82 104h12"/>'
    + '<path class="dd-cheio dd-linha" d="M30 56c0-18 13-32 30-32s30 14 30 32-13 26-30 26-30-8-30-26z"/>'
    + '<path class="dd-claro dd-linha" d="M46 24c2-8 8-12 14-12s12 4 14 12z"/>'
    + '<circle class="dd-tinta" cx="50" cy="48" r="3.4"/><circle class="dd-tinta" cx="70" cy="48" r="3.4"/>'
    + '<path class="dd-claro dd-linha" d="M46 60h28c0 8-6 13-14 13s-14-5-14-13z"/>',
  // Colher de pedreiro de ponta para cima, com o cabo de madeira embaixo.
  colher: `${FUNDO}`
    + '<path class="dd-cheio dd-linha" d="M60 12L92 66c-10 6-21 9-32 9s-22-3-32-9z"/>'
    + '<path class="dd-linha" d="M60 75v8"/>'
    + '<rect class="dd-claro dd-linha" x="53" y="83" width="14" height="26" rx="6"/>'
    + '<path class="dd-claro-traco" d="M60 26v34"/>',
  // Capacete de frente, com a aba e o friso do meio.
  capacete: `${FUNDO}`
    + '<path class="dd-cheio dd-linha" d="M24 76c0-24 16-42 36-42s36 18 36 42z"/>'
    + '<rect class="dd-cheio dd-linha" x="12" y="76" width="96" height="12" rx="6"/>'
    + '<path class="dd-claro dd-linha" d="M54 36h12v40H54z"/>'
    + '<path class="dd-linha" d="M36 96c6 8 14 12 24 12s18-4 24-12"/>',
  // Laje em cima de três pilares, com a ponta do ferro para fora e uma escora.
  laje: `${FUNDO}${CHAO}`
    + '<path class="dd-linha" d="M30 30v-12M60 30v-12M90 30v-12"/>'
    + '<rect class="dd-cheio dd-linha" x="12" y="30" width="96" height="16" rx="2"/>'
    + '<rect class="dd-claro dd-linha" x="20" y="46" width="12" height="58"/>'
    + '<rect class="dd-claro dd-linha" x="88" y="46" width="12" height="58"/>'
    + '<path class="dd-linha" d="M60 46v58M50 104l10-12 10 12"/>',
  // Carrinho de mão de lado: a caçamba, a roda na frente, o cabo e o pé atrás.
  carrinho: `${FUNDO}${CHAO}`
    + '<path class="dd-linha" d="M36 92l22-18M80 74l26-16M76 74l4 30"/>'
    + '<path class="dd-cheio dd-linha" d="M16 46h76l-14 30H34z"/>'
    + '<circle class="dd-claro dd-linha" cx="32" cy="92" r="12"/>'
    + '<circle class="dd-tinta" cx="32" cy="92" r="3"/>',
  // Tijolo de furo, em pé, de cara séria.
  tijolo: `${FUNDO}${CHAO}`
    + '<path class="dd-claro dd-linha" d="M18 44l16-16h70L88 44z"/>'
    + '<path class="dd-cheio dd-linha" d="M88 44l16-16v60L88 104z"/>'
    + '<rect class="dd-cheio dd-linha" x="18" y="44" width="70" height="60" rx="2"/>'
    + '<rect class="dd-claro dd-linha" x="26" y="52" width="14" height="14" rx="2"/>'
    + '<rect class="dd-claro dd-linha" x="46" y="52" width="14" height="14" rx="2"/>'
    + '<rect class="dd-claro dd-linha" x="66" y="52" width="14" height="14" rx="2"/>'
    + '<circle class="dd-tinta" cx="42" cy="80" r="3"/><circle class="dd-tinta" cx="64" cy="80" r="3"/>'
    + '<path class="dd-linha" d="M44 94h18"/>',
});

/** Os 6 moldes, na ordem de js/nucleo/comunidade-tipos.js (MOLDES): `{ id, nome }`. */
export const MOLDES = Object.freeze(IDS_DOS_MOLDES.map((id) => Object.freeze({ id, nome: `molde.${id}` })));

/** O id é de um molde? */
export function ehMolde(id) {
  return typeof id === 'string' && Object.hasOwn(CORPOS, id);
}

/**
 * O desenho de um molde (SVG, sem texto; quem usa põe o nome por perto).
 * @param {string} id
 * @param {{classe?: string}} [o]
 */
export function desenhoDoMolde(id, { classe = '' } = {}) {
  if (!ehMolde(id)) throw new TypeError(`molde sem desenho: ${id}`);
  const mais = classe ? ` ${classe.replace(/[^a-z0-9 -]/g, '')}` : '';
  return cru(`<svg class="esp-molde dd${mais}" data-esp-molde="${id}" viewBox="0 0 120 120" width="120" height="120" aria-hidden="true" focusable="false">${CORPOS[id]}</svg>`);
}

/**
 * O meme montado para ver na tela: o texto de cima, a imagem (foto já pronta ou molde) e o texto de baixo. O texto
 * entra sempre como texto; para o leitor de tela, o meme é uma imagem com o texto inteiro.
 * @param {{molde?: string|null, foto?: string|null, alt?: string, cima?: string, baixo?: string}} o
 *   foto: endereço `blob:` da foto já redesenhada
 */
export function memeEmHtml({ molde = null, foto = null, alt = '', cima = '', baixo = '' } = {}) {
  const de = (s) => (typeof s === 'string' ? s.trim() : '');
  const alto = de(cima);
  const embaixo = de(baixo);
  const nome = ehMolde(molde) ? t(`molde.${molde}`) : de(alt);
  const leitura = [nome, alto, embaixo].filter(Boolean).join('. ');
  const imagem = foto
    ? html`<img class="esp-meme-foto" src="${foto}" alt="">`
    : (ehMolde(molde) ? desenhoDoMolde(molde) : '');
  return html`<div class="esp-meme-montado" role="img" aria-label="${leitura}" data-esp-meme-montado>
    ${alto ? html`<p class="esp-meme-linha" aria-hidden="true">${alto}</p>` : ''}
    <div class="esp-meme-imagem">${imagem}</div>
    ${embaixo ? html`<p class="esp-meme-linha" aria-hidden="true">${embaixo}</p>` : ''}
  </div>`;
}
