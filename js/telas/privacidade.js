// Política de privacidade: a tela (#privacidade) e o link curto "Como o app cuida dos seus dados", que vai no cartão
// "Antes de usar" da tela inicial e na tela dos termos. A porta das Configurações fica em js/config.js.
// O texto e a versão são de js/nucleo/politica-de-privacidade.js; quem cuida dos dados (razão social, CNPJ e suporte)
// vem da `empresa` de dados/instalacao.json e, vazia, deixa o texto como sempre.
// A política não pede aceite: ela só informa. Nada é gravado aqui.

import { html } from '../ui.js';
import { lerInstalacao } from '../instalacao.js';
import {
  VERSAO_DA_POLITICA, ROTA_DA_POLITICA, TEXTOS_DA_POLITICA, secoesDaPolitica, dataDaPolitica,
} from '../nucleo/politica-de-privacidade.js';

/** O link curto, numa linha: "Como o app cuida dos seus dados". */
export function linkDaPolitica() {
  return html`<p class="privacidade-link" data-link-da-politica><a href="#${ROTA_DA_POLITICA}">${TEXTOS_DA_POLITICA.link}</a></p>`;
}

async function renderPolitica(ctx) {
  // Quem cuida dos dados (dados/instalacao.json, empresa): vazia, o texto de sempre.
  const instalacao = await lerInstalacao().catch(() => null);
  const secoes = secoesDaPolitica(instalacao ? instalacao.empresa : null);
  ctx.mostrar(html`<article class="pilha termos privacidade" data-privacidade data-versao="${VERSAO_DA_POLITICA}">
    <header class="termos-topo">
      <p class="termos-versao" data-privacidade-versao>Versão de ${dataDaPolitica()}</p>
      <p>${TEXTOS_DA_POLITICA.abertura}</p>
    </header>
    ${secoes.map((s, i) => html`<section class="termos-secao" data-privacidade-secao="${s.id}" aria-labelledby="privacidade-${s.id}">
      <h2 id="privacidade-${s.id}">${i + 1}. ${s.titulo}</h2>
      ${s.paragrafos.map((p) => html`<p>${p}</p>`)}
      ${s.link ? html`<p class="termos-suporte"><a href="${s.link.href}" target="_blank" rel="noopener noreferrer" data-privacidade-suporte>${s.link.rotulo}</a></p>` : ''}
    </section>`)}
    <p class="privacidade-link" data-privacidade-termos><a href="#termos">Ler os termos de uso</a></p>
  </article>`);
}

export const rotas = [
  // Pública: dá para ler antes de criar a conta (e de dentro do link com IA, sem nada de fora).
  { padrao: /^privacidade$/, titulo: TEXTOS_DA_POLITICA.titulo, simulado: false, exemplo: false, publica: true, render: renderPolitica },
];
