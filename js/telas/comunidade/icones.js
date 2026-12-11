// Comunidade: como os ícones novos do espaço são desenhados (desenho da Comunidade, seções 2.4, 3.4 e 3.6). Os desenhos
// ficam em ./desenhos-dos-icones.js (módulo folha, sem importação), que js/ui.js junta em DESENHOS; daqui saem o corpo
// do SVG e `iconeDoEspaco`, no mesmo formato de `ui.icone`. Família `comunidade` (as cores vêm dos tokens de
// css/base.css). Nenhum repete um desenho de js/ui.js (testes/unidade/comunidade-icones.test.js).

import * as ui from '../../ui.js';
import { DESENHOS_DA_COMUNIDADE } from './desenhos-dos-icones.js';

export { DESENHOS_DA_COMUNIDADE };

/** Os nomes dos ícones novos do espaço. */
export const ICONES_DA_COMUNIDADE = Object.freeze(Object.keys(DESENHOS_DA_COMUNIDADE));

const CAMADAS = ['b', 'f', 'd', 'x', 's', 'si', 'sl', 'k'];
const corpos = new Map();

/** O corpo do SVG de um desenho do espaço (as camadas na ordem de js/ui.js). */
export function corpoDoDesenho(nome) {
  if (corpos.has(nome)) return corpos.get(nome);
  const i = DESENHOS_DA_COMUNIDADE[nome];
  if (!i) return '';
  const dentro = {
    b: i.b || '',
    f: (i.fs || '') + (i.f || ''),
    d: (i.d || '') + (i.ds || ''),
    x: (i.x || '') + (i.xs || ''),
    s: (i.fs || '') + (i.s || '') + (i.xs || '') + (i.ds || ''),
    si: i.si || '',
    sl: i.sl || '',
    k: i.k || '',
  };
  let corpo = CAMADAS.map((c) => (dentro[c] ? `<g class="ic-${c}">${dentro[c]}</g>` : '')).join('');
  if (i.rot) corpo = `<g transform="rotate(${i.rot} 12 12)">${corpo}</g>`;
  corpos.set(nome, corpo);
  return corpo;
}

/**
 * Ícone do espaço (decorativo: aria-hidden). Nome que js/ui.js já conhece (os de sempre e, depois da junção, os do
 * espaço) sai de `ui.icone`; os novos, daqui, no mesmo formato. Nome que não existe cai no `ui.icone` (glifo "info").
 */
export function iconeDoEspaco(nome, classe = '') {
  if (ui.nomeDoIcone(nome) || !Object.hasOwn(DESENHOS_DA_COMUNIDADE, nome)) return ui.icone(nome, classe);
  return ui.cru(`<svg class="icone ic fam-comunidade${classe ? ` ${ui.esc(classe)}` : ''}" data-ic="${nome}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${corpoDoDesenho(nome)}</svg>`);
}
