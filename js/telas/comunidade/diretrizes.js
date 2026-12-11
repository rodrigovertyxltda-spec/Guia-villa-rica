// Comunidade: as diretrizes (desenho, seção 3.17). Sete cartões, cada um com um desenho, uma frase, um "pode" em verde
// e um "não pode" com risco, e no fim as duas linhas de sempre e "Ler as diretrizes completas". O mesmo componente
// aparece em três lugares: a tela `comunidade-diretrizes`, o passo das diretrizes ao montar o perfil (entrar.js) e a
// versão curta antes de publicar (parte 4, por `diretrizesCurtas`). O texto longo é do advogado: na tela, só o curto.

import * as ui from '../../ui.js';
import { t } from './textos.js';
import { desenhoDaDiretriz } from './desenhos-das-diretrizes.js';
import { abrirComGuarda } from './casca.js';

const { html } = ui;

/** Os números dos sete cartões, na ordem. */
export const DIRETRIZES = Object.freeze([1, 2, 3, 4, 5, 6, 7]);

/** Um cartão de diretriz (artigo com título, desenho, frase, "pode" e "não pode"). */
export function cartaoDaDiretriz(n) {
  return html`<article class="esp-dir" data-esp-diretriz="${n}" aria-labelledby="esp-dir-${n}">
    <span class="esp-dir-desenho">${desenhoDaDiretriz(n)}</span>
    <h3 class="esp-dir-titulo" id="esp-dir-${n}">${t(`dir.${n}`)}</h3>
    <p class="esp-dir-linha">${t(`dir.${n}.linha`)}</p>
    <p class="esp-dir-pode">${ui.icone('certo')}<span><span class="so-leitor">${t('leitor.pode')} </span>${t(`dir.${n}.pode`)}</span></p>
    <p class="esp-dir-naopode">${ui.icone('fechar')}<span><span class="so-leitor">${t('leitor.naoPode')} </span>${t(`dir.${n}.naoPode`)}</span></p>
  </article>`;
}

/**
 * As diretrizes curtas: os sete cartões e as duas linhas do fim. Para o passo a passo (montar o perfil, antes de
 * publicar) os cartões passam de lado; com leitor de tela é uma lista que se lê de cima para baixo.
 * @param {{ deLado?: boolean, completas?: boolean }} [o] deLado: cartões que se passam de lado; completas: o botão
 *   "Ler as diretrizes completas" (ação `ler-diretrizes-completas`, ligue com `acoesDasDiretrizes`)
 */
export function diretrizesCurtas({ deLado = false, completas = true } = {}) {
  return html`<div class="esp-dirs-bloco" data-esp-diretrizes>
    <ul class="esp-dirs${deLado ? ' esp-dirs-lado' : ''}" role="list">${DIRETRIZES.map((n) => html`<li>${cartaoDaDiretriz(n)}</li>`)}</ul>
    <p class="esp-dir-fim">${t('dir.vida')}</p>
    <p class="esp-dir-fim">${t('dir.equipe')}</p>
    ${completas ? ui.botao({ rotulo: t('dir.completas'), acao: 'ler-diretrizes-completas', tipo: 'texto', largo: true }) : ''}
  </div>`;
}

/** As ações das diretrizes curtas (para juntar no ctx.acoes da tela). */
export function acoesDasDiretrizes() {
  return { 'ler-diretrizes-completas': () => abrirDiretrizesCompletas() };
}

/**
 * "Ler as diretrizes completas": o texto longo ainda está com o advogado; por enquanto a folha diz isso e repete as
 * sete em uma linha cada.
 */
export function abrirDiretrizesCompletas() {
  const f = ui.folha({
    titulo: t('dir.completas'),
    conteudo: html`<div class="pilha" data-esp-diretrizes-completas>
      <p>${t('texto.completoEmRevisao')}</p>
      <ol class="esp-dir-resumo">${DIRETRIZES.map((n) => html`<li><strong>${t(`dir.${n}`)}.</strong> ${t(`dir.${n}.linha`)}</li>`)}</ol>
      <p class="mudo">${t('dir.vida')}</p>
      <p class="mudo">${t('dir.equipe')}</p>
      ${ui.botao({ rotulo: t('comum.pronto'), acao: 'fechar-folha', tipo: 'secundario', largo: true })}
    </div>`,
    acoes: { 'fechar-folha': () => f.fechar(true) },
  });
  return f.fechada;
}

/** "Ler os termos": o texto dos termos está com o advogado; na tela, o que já vale, em poucas linhas. */
export function abrirTermos() {
  const f = ui.folha({
    titulo: t('termos.titulo'),
    conteudo: html`<div class="pilha" data-esp-termos>
      <p>${t('texto.completoEmRevisao')}</p>
      <ul class="esp-linhas-simples">
        <li>${t('entrar.idadeTitulo')}</li>
        <li>${t('dir.equipe')}</li>
        <li>${t('estado.semContaNumero')}</li>
        <li>${t('dir.3.linha')}</li>
      </ul>
      ${ui.botao({ rotulo: t('dir.completas'), acao: 'termos-diretrizes', tipo: 'texto', largo: true })}
      ${ui.botao({ rotulo: t('comum.pronto'), acao: 'fechar-folha', tipo: 'secundario', largo: true })}
    </div>`,
    acoes: {
      'fechar-folha': () => f.fechar(true),
      'termos-diretrizes': () => {
        f.fechar(true);
        abrirDiretrizesCompletas();
      },
    },
  });
  return f.fechada;
}

/** A tela `comunidade-diretrizes` (de Perfil e Configurações; também com a barra). */
export async function telaDiretrizes(ctx) {
  const g = await abrirComGuarda(ctx, { precisa: 'conta' });
  if (!g) return;
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="diretrizes">
    <h2 class="esp-subtitulo">${t('entrar.diretrizesTitulo')}</h2>
    ${diretrizesCurtas()}
  </section>`);
  ctx.acoes(acoesDasDiretrizes());
}
