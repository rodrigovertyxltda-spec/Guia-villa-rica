// Comunidade: "Como a ordem é escolhida" (desenho, seção 3.15). Tela de leitura: cada frase sai de uma seção do
// arquivo da ordem que o servidor manda (GET /ordem), com os números dele; uma frase que o arquivo desmente não aparece
// (js/nucleo/comunidade-ordem.js, frasesQueNaoValem). Os pesos viram barrinhas proporcionais, sem porcentagem.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { numerosDaTela, barrasDosPesos, frasesQueNaoValem } from '../../nucleo/comunidade-ordem.js';
import { t } from './textos.js';
import { abrirComGuarda, mostrarErro, mostrarEstado } from './casca.js';

const { html } = ui;

/**
 * As frases da tela, na ordem, com o que cada uma mostra (puro: o teste confere frase por frase).
 * @param {object} regras o arquivo da ordem (GET /ordem)
 * @returns {{chave: string, texto: string, barras?: {chave: string, rotulo: string, tamanho: number}[]}[]}
 */
export function frasesDaOrdem(regras) {
  const n = numerosDaTela(regras);
  const naoValem = new Set(frasesQueNaoValem(regras));
  const saida = [];
  if (!naoValem.has('ordem.pesa')) {
    const barras = barrasDosPesos(regras)
      .slice()
      .sort((a, b) => b.peso - a.peso)
      .map((b) => ({ chave: b.chave, rotulo: t(`ordem.peso.${b.chave}`), tamanho: Math.max(1, Math.min(10, Math.round(b.tamanho * 10))) }));
    saida.push({ chave: 'ordem.pesa', texto: t('ordem.pesa'), barras });
  }
  if (!naoValem.has('ordem.tipos')) saida.push({ chave: 'ordem.tipos', texto: t('ordem.tipos') });
  if (n.humorNoMaximo === 0) saida.push({ chave: 'ordem.humorNenhum', texto: t('ordem.humorNenhum') });
  else if (!naoValem.has('ordem.humor')) saida.push({ chave: 'ordem.humor', texto: t('ordem.humor', { n: n.humorACada }) });
  saida.push({ chave: 'ordem.jaVista', texto: t('ordem.jaVista', { n: n.jaVista }) });
  if (!naoValem.has('ordem.procurar')) saida.push({ chave: 'ordem.procurar', texto: t('ordem.procurar') });
  saida.push({ chave: 'ordem.naoPesa', texto: t('ordem.naoPesa') });
  saida.push({ chave: 'ordem.voceManda', texto: t('ordem.voceManda') });
  saida.push({ chave: 'ordem.versao', texto: t('ordem.versao', { n: n.versao }) });
  return saida;
}

function desenharFrase(f) {
  if (!f.barras) return html`<p class="esp-ordem-frase" data-ordem-frase="${f.chave}">${f.texto}</p>`;
  return html`<div class="esp-ordem-frase" data-ordem-frase="${f.chave}">
    <p>${f.texto}</p>
    <ul class="esp-pesos" role="list">${f.barras.map((b) => html`<li class="esp-peso" data-ordem-peso="${b.chave}">
      <span class="esp-peso-rotulo">${b.rotulo}</span>
      <span class="esp-peso-trilho" aria-hidden="true"><span class="esp-peso-barra" data-tamanho="${b.tamanho}"></span></span>
    </li>`)}</ul>
  </div>`;
}

/** A tela `comunidade-ordem`. */
export async function telaOrdem(ctx) {
  const g = await abrirComGuarda(ctx, { precisa: 'conta' });
  if (!g) return;
  let regras;
  try {
    regras = await porta.ordem();
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }
  let frases;
  try {
    frases = frasesDaOrdem(regras);
  } catch {
    // Arquivo fora do formato: melhor não dizer nada do que dizer errado.
    mostrarEstado(ctx, 'erro');
    return;
  }
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="ordem">
    ${frases.map((f) => desenharFrase(f))}
  </section>`);
}
