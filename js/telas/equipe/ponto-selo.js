// O selo do ponto na linha de uma pessoa ("na obra 07:12 · saiu 16:30") e a sugestão de meio dia, para a tela do
// ponto e para a presença do dia (js/telas/equipe/presencas.js). Separado para as duas telas não se importarem.

import { html, icone } from '../../ui.js';
import { textoDoSelo, tomDoSelo, textoDasHoras } from '../../nucleo/ponto.js';
import { NOME_DA_FRACAO } from './comum.js';

/** O selo do ponto de uma pessoa no dia (para a linha de presença): "na obra 07:12 · saiu 16:30". */
export function seloDoPonto(resumo) {
  if (!resumo || !resumo.entrada) return '';
  const e = resumo.entrada;
  const saiu = resumo.saida ? ` · saiu ${resumo.saida.hora}` : '';
  return html`<span class="ponto-selo ponto-selo-${tomDoSelo(e)}" data-ponto-selo="${e.situacao}">${icone('pinoRelogio')}<span>${textoDoSelo(e)}${saiu}</span></span>`;
}

/** Linha da sugestão do ponto para quem toca a obra: "Ponto: 4h10 na obra. Sugestão: meio dia." */
export function sugestaoDoPonto(resumo, presenca) {
  if (!resumo || !resumo.saida || resumo.fracaoSugerida !== 0.5) return '';
  if (presenca && Number(presenca.fracao) === 0.5) return '';
  return html`<p class="mudo pequeno" data-sugestao-ponto="0.5">Ponto: ${textoDasHoras(resumo.minutos)} entre a chegada e a saída. Sugestão: ${NOME_DA_FRACAO[0.5]}. Quem toca a obra decide.</p>`;
}
