// Modelos de portão (pedido do dono, 19/12/2026: "tiver como colocar até modelo de portões"). Rota 'portoes': o
// catálogo de dados/portoes.json, com o desenho de cada tipo no muro (e a seta de como abre), o que é, onde serve e os
// cuidados (espaço de abertura, vão livre, motor). Abre com ou sem obra.
//
// Tipos genéricos, sem marca e sem preço. O desenho é do próprio app (js/nucleo/portoes.js, cenaDoPortao): só ids e
// números conferidos entram no SVG; todo texto do arquivo entra como texto, nunca como HTML.
// Cada portão leva ao "Portão na foto" já com o modelo escolhido ('portao-na-foto-<id>').

import { AVISO_DOS_PORTOES, cenaDoPortao, lerPortoes } from '../nucleo/portoes.js';
import { html, cru, botao, nota, explica, vazio, secao, lista, comoFunciona } from '../ui.js';

/** Rota do catálogo. */
export const ROTA_DOS_PORTOES = 'portoes';

let leitura = null;

function lerArquivo() {
  if (!leitura) {
    leitura = fetch(new URL('../../dados/portoes.json', import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error('não deu para ler os portões');
        return r.json();
      })
      .then(lerPortoes)
      .catch((erro) => {
        leitura = null; // deixa tentar de novo
        throw erro;
      });
  }
  return leitura;
}

const JEITO_DE_ABRIR = Object.freeze({
  sobe: 'Sobe',
  corre: 'Corre de lado',
  'duas-folhas': 'Abre em 2 folhas',
  pivo: 'Gira no eixo',
  porta: 'Abre como porta',
});

function cartaoDoPortao(p) {
  const rotulo = `Desenho do portão ${p.nome.toLowerCase()} entre dois pilares do muro. A seta mostra como ele abre.`;
  return html`<article class="port-cartao" id="${`portao-${p.id}`}" data-portao="${p.id}" aria-labelledby="${`port-nome-${p.id}`}">
    <div class="port-figura"><svg class="port-desenho" viewBox="0 0 320 196" width="100%" role="img" aria-label="${rotulo}">${cru(cenaDoPortao(p.id))}</svg></div>
    <div class="port-texto">
      <div class="port-cabeca">
        <h2 class="port-nome" id="${`port-nome-${p.id}`}">${p.nome}</h2>
        <span class="port-abre">${JEITO_DE_ABRIR[p.abre] || ''}</span>
      </div>
      <p class="port-oquee">${p.oQueE}</p>
      <p class="port-onde"><strong>Onde serve:</strong> ${p.ondeServe}</p>
      <details class="port-cuidados" data-cuidados>
        <summary>Cuidados <span class="mudo pequeno">(${p.cuidados.length})</span></summary>
        <ul>${p.cuidados.map((c) => html`<li>${c}</li>`)}</ul>
      </details>
      ${botao({ rotulo: 'Ver na foto da minha casa', href: `#portao-na-foto-${p.id}`, tipo: 'secundario', icone: 'portaoNaFoto', largo: true, dados: { experimentar: p.id } })}
    </div>
  </article>`;
}

const COMO_FUNCIONA = [
  'Cada tipo tem um desenho do próprio app. A cor e o desenho do seu portão você combina com o serralheiro.',
  'O jeito de abrir (subir, correr, abrir em folhas, girar) e o desenho da folha (grade, chapa, madeira, vidro) se misturam: um portão de correr pode ser de grade ou de chapa.',
  'O app não dá preço de portão: peça orçamento com a medida do vão.',
];

async function render(ctx) {
  let catalogo;
  try {
    catalogo = await lerArquivo();
  } catch {
    ctx.mostrar(vazio({
      icone: 'portao',
      titulo: 'Não deu para abrir os modelos de portão',
      texto: 'Confira a internet e tente de novo.',
      acoes: botao({ rotulo: 'Tentar de novo', acao: 'tentar-portoes', tipo: 'secundario', icone: 'recarregar' }),
    }));
    ctx.acoes({ 'tentar-portoes': () => ctx.atualizar() });
    return;
  }
  ctx.mostrar(html`<div class="pilha port" data-portoes>
    ${explica('Tipos comuns de portão, com desenho, onde serve e os cuidados de cada um.')}
    <div data-aviso-dos-portoes>${nota({ tipo: 'info', texto: AVISO_DOS_PORTOES })}</div>
    <a class="port-experimentar" href="#portao-na-foto" data-ir-portao-na-foto>
      <span class="port-experimentar-titulo">Veja o portão na foto da sua casa</span>
      <span class="port-experimentar-sub">Tire a foto da frente, marque os 4 cantos do vão e escolha o modelo e a cor.</span>
    </a>
    <div class="port-lista" data-lista-de-portoes>${catalogo.portoes.map(cartaoDoPortao)}</div>
    ${catalogo.cuidadosGerais.length ? secao('Antes de encomendar', html`<ul class="port-gerais" data-cuidados-gerais>${catalogo.cuidadosGerais.map((c) => html`<li>${c}</li>`)}</ul>`) : ''}
    ${secao('Mais da frente da casa', lista([
    { titulo: 'Fachadas de casa comum', sub: 'Jeitos de frente, com desenho e materiais', icone: 'frenteDeCasa', href: '#fachadas', dados: { atalho: 'fachadas' } },
    { titulo: 'Cor da fachada pela foto', sub: 'Abra a foto da frente da casa e toque na fachada', icone: 'roloNaFoto', href: '#cor-parede', dados: { atalho: 'cor-parede' } },
  ]))}
    ${comoFunciona(html`<ul class="como-funciona-lista">${COMO_FUNCIONA.map((t) => html`<li>${t}</li>`)}</ul>`)}
  </div>`);
}

export const rotas = [
  { padrao: /^portoes$/, titulo: 'Modelos de portão', simulado: false, exemplo: false, render },
];
