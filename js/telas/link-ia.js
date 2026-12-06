// O selo "IA ligada/desligada" e os dois links do app (Configurações e menu Mais).
// - Fora do Claude (o link do GitHub), com linkComIA em dados/instalacao.json: "Abrir com IA" e "Levar minhas obras
//   para o link com IA" (gera o backup pelo caminho de sempre e mostra os passos).
// - Dentro do Claude (o link com IA), com linkDoApp: "Abrir o app sem IA" e "Levar minhas obras para o link sem IA".
// Sem o link no arquivo, nada sobre o outro link aparece. Os endereços só entram se começam com https://
// (js/instalacao.js, linkSeguro). Cada link tem os próprios dados: as obras passam de um para o outro pelo backup.

import { html, botao, folha, nota } from '../ui.js';
import * as ia from '../servicos/ia.js';
import { lerInstalacao } from '../instalacao.js';
import { abrirLink } from '../compartilhar.js';
import { seloDaIAAgora } from './ia-selo.js';

/** Textos do bloco (os mesmos no Configurações e no Mais). */
export const TEXTOS_DO_LINK = Object.freeze({
  abrirComIA: 'Abrir com IA',
  abrirSemIA: 'Abrir o app sem IA',
  levarParaComIA: 'Levar minhas obras para o link com IA',
  levarParaSemIA: 'Levar minhas obras para o link sem IA',
  explicaComIA: 'O link com IA abre o app dentro do Claude: a IA ajuda a ler a frase da obra, o pedido e a foto da nota. As obras de um link não aparecem sozinhas no outro: leve pelo backup.',
  explicaSemIA: 'O link sem IA é o app de sempre, que também funciona sem internet. As obras de um link não aparecem sozinhas no outro: leve pelo backup.',
  passosParaComIA: ['Toque em Abrir com IA.', 'Lá, toque em "Já tenho um backup deste app" e escolha o arquivo.'],
  passosParaSemIA: ['Toque em Abrir o app sem IA.', 'Lá, toque em "Já tenho um backup deste app" e escolha o arquivo.'],
});

/**
 * Qual é o outro link, deste lugar: dentro do Claude, o link sem IA; fora, o link com IA. null quando o arquivo de
 * instalação não traz o endereço.
 * @returns {Promise<{comIA: boolean, endereco: string}|null>} comIA: o outro link é o com IA
 */
export async function outroLink() {
  const inst = await lerInstalacao();
  if (ia.noClaude()) return inst.linkDoApp ? { comIA: false, endereco: inst.linkDoApp } : null;
  return inst.linkComIA ? { comIA: true, endereco: inst.linkComIA } : null;
}

/**
 * O bloco do outro link, com os dois botões. Vazio sem o endereço no arquivo de instalação.
 * @returns {Promise<import('../ui.js').Trecho|''>}
 */
export async function blocoDoOutroLink() {
  const outro = await outroLink();
  if (!outro) return '';
  return html`<div class="pilha-p" data-outro-link="${outro.comIA ? 'com-ia' : 'sem-ia'}">
    <p class="mudo">${outro.comIA ? TEXTOS_DO_LINK.explicaComIA : TEXTOS_DO_LINK.explicaSemIA}</p>
    ${botao({ rotulo: outro.comIA ? TEXTOS_DO_LINK.abrirComIA : TEXTOS_DO_LINK.abrirSemIA, acao: 'abrir-outro-link', icone: 'avancar', largo: true })}
    ${botao({ rotulo: outro.comIA ? TEXTOS_DO_LINK.levarParaComIA : TEXTOS_DO_LINK.levarParaSemIA, acao: 'levar-obras', icone: 'baixar', tipo: 'secundario', largo: true })}
  </div>`;
}

/**
 * O selo da IA e o bloco do outro link, juntos.
 * @returns {Promise<import('../ui.js').Trecho>}
 */
export async function blocoDaIA() {
  const [selo, outro] = await Promise.all([seloDaIAAgora(), blocoDoOutroLink()]);
  return html`<div class="pilha" data-bloco-da-ia>${selo}${outro}</div>`;
}

function passos(outro) {
  const lista = outro.comIA ? TEXTOS_DO_LINK.passosParaComIA : TEXTOS_DO_LINK.passosParaSemIA;
  return html`<ol class="passos" data-passos-do-link>${lista.map((p) => html`<li>${p}</li>`)}</ol>`;
}

/**
 * As ações do bloco, para ctx.acoes.
 * @param {{exportar: () => Promise<boolean>}} o exportar: o fluxo de exportar do backup (js/config.js)
 */
export function acoesDoOutroLink(o) {
  const abrir = async () => {
    const outro = await outroLink();
    if (!outro) return;
    abrirLink(outro.endereco, {
      titulo: outro.comIA ? 'Copie o link com IA' : 'Copie o link sem IA',
      explica: 'A janela nova não abriu por aqui. Copie o endereço e abra no navegador.',
    });
  };
  return {
    'abrir-outro-link': abrir,
    'levar-obras': async () => {
      const outro = await outroLink();
      if (!outro) return;
      const entregue = await o.exportar();
      if (!entregue) return;
      folha({
        titulo: outro.comIA ? 'Agora, no link com IA' : 'Agora, no link sem IA',
        conteudo: html`<div class="pilha-p" data-levar-obras>
          ${nota({ tipo: 'ok', texto: 'O backup com as suas obras está salvo.' })}
          ${passos(outro)}
          ${botao({ rotulo: outro.comIA ? TEXTOS_DO_LINK.abrirComIA : TEXTOS_DO_LINK.abrirSemIA, acao: 'abrir-outro-link', icone: 'avancar', largo: true })}
        </div>`,
        acoes: { 'abrir-outro-link': abrir },
      });
    },
  };
}
