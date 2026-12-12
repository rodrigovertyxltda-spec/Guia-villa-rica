// Comunidade: o botãozinho da tela inicial (desenho, seções 2.2, 2.3 e 2.5). O desenho próprio com a palavra do
// espaço embaixo, o pontinho de novidade (sem número) e o nome para o leitor de tela. Só aparece quando
// porta.visivel() diz sim; escondido, no lugar fica um marcador vazio e escondido, sem nada que diga que o espaço existe.
// Desde o pedido do parceiro (12/12/2026) o espaço fica na barra de abas de baixo (js/abas.js), com `abaDoEspaco()`:
// a aba do espaço, com o pontinho e o mesmo nome para o leitor de tela. `botaoDoEspaco()` (o botão do cabeçalho)
// continua aqui para quem quiser o formato antigo; a tela inicial não o usa mais.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { PALAVRA_DO_ESPACO } from '../../nucleo/comunidade-nome.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { comecarPilha } from './casca.js';

const { html } = ui;

// Quem ouve a porta para redesenhar o botão (um só: cada desenho da tela inicial troca o anterior).
let pararDeOuvir = null;

function nomeDoBotao(novidade) {
  return novidade ? t('botao.comNovidade') : t('botao.nome');
}

/** O botão em si (só quando o espaço está visível). */
function desenhoDoBotao(novidade) {
  return html`<button class="botao-icone banco-icone banco-espaco" type="button" data-acao="abrir-espaco" data-esp-botao aria-label="${nomeDoBotao(novidade)}" title="${t('botao.nome')}">${iconeDoEspaco('capacetesConversando')}<span class="banco-espaco-legenda" aria-hidden="true">${PALAVRA_DO_ESPACO}</span><span class="esp-pontinho banco-espaco-ponto" data-esp-botao-ponto${novidade ? '' : ui.cru(' hidden')}></span></button>`;
}

/** A aba do espaço da barra de abas de baixo: o desenho do espaço, a palavra embaixo e o pontinho de novidade. */
function desenhoDaAba(novidade) {
  return html`<button class="aba-app aba-espaco" type="button" data-acao="abrir-espaco" data-esp-botao data-aba="espaco" aria-label="${nomeDoBotao(novidade)}">${iconeDoEspaco('capacetesConversando')}<span class="aba-app-rotulo banco-espaco-legenda" aria-hidden="true">${PALAVRA_DO_ESPACO}</span><span class="esp-pontinho aba-app-ponto" data-esp-botao-ponto${novidade ? '' : ui.cru(' hidden')}></span></button>`;
}

/** Atualiza o lugar do botão que já está na tela (aparece, some, acende ou apaga o pontinho). */
function atualizarNaTela({ visivel, novidade }) {
  for (const lugar of document.querySelectorAll('[data-esp-botao-lugar]')) atualizarLugar(lugar, { visivel, novidade });
}

function atualizarLugar(lugar, { visivel, novidade }) {
  if (!visivel) {
    lugar.hidden = true;
    lugar.replaceChildren();
    return;
  }
  const botao = lugar.querySelector('[data-esp-botao]');
  if (!botao) {
    const desenho = lugar.hasAttribute('data-esp-aba') ? desenhoDaAba(novidade) : desenhoDoBotao(novidade);
    lugar.innerHTML = desenho.toString();
    lugar.hidden = false;
    return;
  }
  lugar.hidden = false;
  botao.setAttribute('aria-label', nomeDoBotao(novidade));
  const ponto = botao.querySelector('[data-esp-botao-ponto]');
  if (ponto) ponto.hidden = !novidade;
}

/** Abre o espaço: com convite guardado pelo link, vai direto para a entrada (o código já no campo). */
export function abrirOEspaco() {
  comecarPilha();
  location.hash = porta.conviteGuardado() ? '#comunidade-entrar' : '#comunidade';
}

/**
 * O botão do espaço para o cabeçalho da tela inicial.
 * Quem chama a consulta da novidade (porta.atualizarBotao, ao abrir e a cada 5 minutos) é novidade.js, ligado pela
 * integração na tela inicial; aqui o botão só ouve a porta e se redesenha.
 * @returns {{ html: import('../../ui.js').Trecho, acoes: Record<string, Function> }}
 */
export function botaoDoEspaco() {
  if (pararDeOuvir) pararDeOuvir();
  pararDeOuvir = porta.aoMudarBotao((o) => atualizarNaTela(o));
  const visivel = porta.visivel();
  const novidade = visivel && porta.temNovidade();
  return {
    html: html`<span class="banco-espaco-lugar" data-esp-botao-lugar${visivel ? '' : ui.cru(' hidden')}>${visivel ? desenhoDoBotao(novidade) : ''}</span>`,
    acoes: { 'abrir-espaco': () => abrirOEspaco() },
  };
}

/**
 * A aba do espaço para a barra de abas de baixo (js/abas.js): o lugar (escondido quando o espaço não aparece para a
 * pessoa) e a ação. Quem chama liga `abrir-espaco` a abrirOEspaco.
 * @returns {{ html: import('../../ui.js').Trecho, acoes: Record<string, Function> }}
 */
export function abaDoEspaco() {
  if (pararDeOuvir) pararDeOuvir();
  pararDeOuvir = porta.aoMudarBotao((o) => atualizarNaTela(o));
  const visivel = porta.visivel();
  const novidade = visivel && porta.temNovidade();
  return {
    html: html`<span class="aba-app-lugar" data-esp-botao-lugar data-esp-aba${visivel ? '' : ui.cru(' hidden')}>${visivel ? desenhoDaAba(novidade) : ''}</span>`,
    acoes: { 'abrir-espaco': () => abrirOEspaco() },
  };
}

/** Para de ouvir a porta (a tela inicial saiu de vez; chamar é opcional). */
export function pararOBotao() {
  if (pararDeOuvir) pararDeOuvir();
  pararDeOuvir = null;
}
