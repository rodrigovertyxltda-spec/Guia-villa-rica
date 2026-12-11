// O nome do espaço, num lugar só (desenho da Comunidade, seção 2.1). Na tela, o espaço se chama sempre
// NOME_DO_ESPACO: o nome do app (js/marca.js) + a palavra do espaço. Trocar a palavra é trocar a linha abaixo; trocar o
// nome do app em js/marca.js troca o espaço junto. Nenhum outro arquivo escreve a palavra nem o nome do app à mão
// (teste em testes/unidade/comunidade-nome.test.js).

import { NOME } from '../marca.js';

/** A palavra que diz que ali as pessoas se encontram (decisão do dono; outras opções na seção 2.1). */
export const PALAVRA_DO_ESPACO = 'Interage';

/** O nome do espaço como aparece na tela. */
export const NOME_DO_ESPACO = `${NOME} ${PALAVRA_DO_ESPACO}`;

/** As trocas dos textos de tela: {app}, {espaco} e {palavra}. */
export const NOMES_PARA_OS_TEXTOS = Object.freeze({ app: NOME, espaco: NOME_DO_ESPACO, palavra: PALAVRA_DO_ESPACO });
