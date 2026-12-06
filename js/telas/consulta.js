// Consultar a obra: busca por palavras no conteúdo da obra (informações do projeto, guias, pranchas, lista de
// material e quantitativos das etapas). Sem IA e sem internet: compara palavras com buscarNoConteudo
// (js/nucleo/conteudo.js), em cima do que já está no aparelho. Cada resultado diz o tipo e o caminho para abrir.
// Também a tela dos quantitativos de execução (js/telas/conteudo/quantitativos.js), para onde o resultado leva.

import * as dados from '../dados.js';
import { buscarNoConteudo } from '../nucleo/conteudo.js';
import { html, botao, etiqueta, nota, icone } from '../ui.js';
import { botaoDoMicrofone, linhaDaVoz } from './voz.js';
import { rotaDaObra, contagem } from './conteudo/comum.js';
import { renderQuantitativos } from './conteudo/quantitativos.js';

const ESPERA_AO_DIGITAR_MS = 250;
const ultimaPergunta = new Map(); // obraId → texto (volta preenchido quando a pessoa abre um resultado e volta)

/**
 * Deixa a pergunta pronta para a Consulta da obra (a pergunta escrita ou falada na barra de baixo da tela inicial):
 * a tela abre com o texto no campo e os resultados. Só texto: o campo e a busca tratam como texto.
 * @param {string} obraId
 * @param {string} texto
 */
export function perguntarNaConsulta(obraId, texto) {
  ultimaPergunta.set(obraId, String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, 120));
}

const TIPOS = Object.freeze({
  guia: 'Guia',
  fato: 'Informação do projeto',
  projeto: 'Projeto',
  item: 'Item da lista',
  quantitativo: 'Quantitativo',
});

/** O que a busca precisa, lido uma vez por tela: tudo da obra, mais os fatos (os sem obra valem para todas). */
async function conteudoDaObra(obra) {
  const daObra = (colecao) => dados.listar(colecao, { obra: obra.id });
  const [fatos, guias, projetos, itens, etapas, locais] = await Promise.all([
    dados.listar('fatos'), daObra('guias'), daObra('projetos'), daObra('itens'), daObra('etapas'), daObra('locais'),
  ]);
  return { fatos, guias, projetos, itens, etapas, locais, obras: [obra] };
}

/** Caminho e endereço de cada resultado. */
function destinoDe(r, obra, mapas) {
  const id = obra.id;
  if (r.tipo === 'guia') return { href: `#${rotaDaObra(id, 'guia', r.id)}`, caminho: `Guias › ${r.titulo}` };
  if (r.tipo === 'projeto') {
    const p = mapas.projeto.get(r.id);
    return { href: `#${rotaDaObra(id, 'projeto', r.id)}`, caminho: ['Projetos', p && (p.disciplinaNome || p.disciplina), p && p.codigo].filter(Boolean).join(' › ') };
  }
  if (r.tipo === 'item') {
    const item = mapas.item.get(r.id);
    const etapa = item ? mapas.etapa.get(item.etapa) : null;
    return { href: `#${rotaDaObra(id, 'item', r.id)}`, caminho: ['Lista de material', etapa && etapa.nome].filter(Boolean).join(' › ') };
  }
  if (r.tipo === 'quantitativo') {
    const etapa = mapas.etapa.get(r.id);
    return { href: `#${rotaDaObra(id, 'quantitativos', r.id)}`, caminho: ['Quantitativos', etapa && etapa.nome].filter(Boolean).join(' › ') };
  }
  // Informação do projeto: abre a prancha citada (a primeira que a obra tem).
  const pranchas = (r.referencias || []).map((codigo) => mapas.projetoDoCodigo.get(codigo)).filter(Boolean);
  if (pranchas.length) return { href: `#${rotaDaObra(id, 'projeto', pranchas[0].id)}`, caminho: `Projetos › ${pranchas.map((p) => p.codigo).join(', ')}`, outras: pranchas.slice(1) };
  return { href: null, caminho: 'Informação geral do projeto' };
}

function cartaoDoResultado(r, ctx, mapas) {
  const destino = destinoDe(r, ctx.obra, mapas);
  const corpo = html`<span class="resultado-topo">${etiqueta(TIPOS[r.tipo] || 'Resultado', r.tipo === 'fato' ? 'ok' : 'neutro')}</span>
    <span class="resultado-titulo">${r.titulo}</span>
    ${r.trecho ? html`<span class="resultado-trecho">${r.trecho}</span>` : ''}
    <span class="resultado-caminho" data-caminho>${icone('avancar')}<span>${destino.caminho}</span></span>`;
  const extras = [];
  for (const p of destino.outras || []) {
    extras.push(botao({ rotulo: `Abrir ${p.codigo}`, href: `#${rotaDaObra(ctx.obra.id, 'projeto', p.id)}`, tipo: 'texto', icone: 'documento' }));
  }
  if (r.tipo === 'item' && ctx.pode('pedirMaterial') && ctx.obra.situacao !== 'fechada') {
    extras.push(botao({ rotulo: 'Pedir este item', href: `#${rotaDaObra(ctx.obra.id, 'pedir', r.id)}`, tipo: 'texto', icone: 'carrinho', dados: { pedir: r.id } }));
  }
  return html`<li class="resultado" data-resultado data-tipo="${r.tipo}" data-id="${r.id}">
    ${destino.href ? html`<a class="resultado-corpo resultado-toque" href="${destino.href}">${corpo}</a>` : html`<div class="resultado-corpo">${corpo}</div>`}
    ${extras.length ? html`<div class="resultado-extras">${extras}</div>` : ''}
  </li>`;
}

function blocoDeResultados(titulo, resultados, ctx, mapas, marca) {
  if (!resultados.length) return '';
  return html`<section class="secao" data-bloco="${marca}"><header class="secao-topo"><h2>${titulo}</h2><span class="mudo pequeno">${contagem(resultados.length, 'resultado', 'resultados')}</span></header>
    <ul class="resultados">${resultados.map((r) => cartaoDoResultado(r, ctx, mapas))}</ul></section>`;
}

function desenharResultados(pergunta, conteudo, ctx, mapas) {
  const texto = String(pergunta || '').trim();
  if (!texto) {
    return html`<p class="mudo" data-sem-pergunta>Escreva uma ou mais palavras: o app mostra primeiro o que tem todas elas. Por exemplo: o nome de uma peça, de um material ou de um lugar da obra.</p>`;
  }
  const opcoes = { obra: ctx.obra.id };
  let doProjeto = buscarNoConteudo(conteudo, texto, { ...opcoes, tipos: ['guia', 'fato', 'projeto'] });
  let daLista = buscarNoConteudo(conteudo, texto, { ...opcoes, tipos: ['item', 'quantitativo'] });
  // Nada com todas as palavras: mostra o que tem a maioria delas, dizendo isso.
  let comParte = false;
  if (!doProjeto.length && !daLista.length) {
    doProjeto = buscarNoConteudo(conteudo, texto, { ...opcoes, tipos: ['guia', 'fato', 'projeto'], parte: true });
    daLista = buscarNoConteudo(conteudo, texto, { ...opcoes, tipos: ['item', 'quantitativo'], parte: true });
    comParte = doProjeto.length + daLista.length > 0;
  }
  if (!doProjeto.length && !daLista.length) {
    return html`<div data-nada-achado>${nota({ tipo: 'info', titulo: 'Nada encontrado.', texto: 'Tente uma palavra só ou outro jeito de escrever.' })}</div>`;
  }
  return html`<p class="so-leitor">${contagem(doProjeto.length + daLista.length, 'resultado', 'resultados')}</p>
    ${comParte ? html`<p class="mudo" data-com-parte>Nada tem todas as palavras. Estes têm parte delas.</p>` : ''}
    ${blocoDeResultados('No projeto e nos guias', doProjeto, ctx, mapas, 'projeto')}
    ${blocoDeResultados('Na lista de material e nas etapas', daLista, ctx, mapas, 'lista')}`;
}

async function renderConsulta(ctx, obraId) {
  const conteudo = await conteudoDaObra(ctx.obra);
  const mapas = {
    projeto: new Map(conteudo.projetos.map((p) => [p.id, p])),
    projetoDoCodigo: new Map(),
    item: new Map(conteudo.itens.map((i) => [i.id, i])),
    etapa: new Map(conteudo.etapas.map((e) => [e.id, e])),
  };
  for (const p of conteudo.projetos) if (p.codigo && !mapas.projetoDoCodigo.has(p.codigo)) mapas.projetoDoCodigo.set(p.codigo, p);
  const pergunta = ultimaPergunta.get(obraId) || '';

  ctx.mostrar(html`<div class="pilha conteudo-consulta" data-consulta>
    <form class="consulta-form" data-acao="consultar" role="search" novalidate data-voz-grupo>
      <label class="campo-rotulo" for="pergunta-da-obra">O que você quer saber da obra?</label>
      <div class="consulta-linha">
        <input class="entrada" id="pergunta-da-obra" name="pergunta" type="search" value="${pergunta}" autocomplete="off" enterkeyhint="search" maxlength="120" placeholder="Ex.: sapata, telha, piso">
        ${botaoDoMicrofone('pergunta-da-obra')}
        ${botao({ rotulo: 'Consultar', envia: true })}
      </div>
      ${linhaDaVoz()}
      <p class="voz-estado" data-voz-estado role="status" aria-live="polite" hidden></p>
      <p class="mudo pequeno">Busca por palavra no projeto, nos guias e na lista de material, sem internet.</p>
    </form>
    <div class="pilha" data-resultados data-pergunta="${pergunta.trim()}" aria-live="polite">${desenharResultados(pergunta, conteudo, ctx, mapas)}</div>
  </div>`);

  const lugar = ctx.raiz.querySelector('[data-resultados]');
  const entrada = ctx.raiz.querySelector('#pergunta-da-obra');
  const responder = (texto) => {
    ultimaPergunta.set(obraId, texto);
    lugar.innerHTML = desenharResultados(texto, conteudo, ctx, mapas).toString();
    lugar.dataset.pergunta = String(texto || '').trim();
    // O campo foi "usado": não conta como texto por guardar (a tela pode se refazer por cima).
    entrada.defaultValue = texto;
  };
  let relogio = null;
  const aoDigitar = () => {
    clearTimeout(relogio);
    relogio = setTimeout(() => responder(entrada.value), ESPERA_AO_DIGITAR_MS);
  };
  entrada.addEventListener('input', aoDigitar);
  ctx.aoSair(() => {
    clearTimeout(relogio);
    entrada.removeEventListener('input', aoDigitar);
  });
  ctx.acoes({
    consultar: (form, evento, valores) => {
      clearTimeout(relogio);
      responder(valores.pergunta || '');
    },
  });
}

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-consulta$/,
    titulo: 'Consultar a obra',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Consultar a obra', sub: 'Busca por palavra no projeto, nos guias e na lista', icone: 'info', ordem: 38 },
    render: renderConsulta,
  },
  {
    padrao: /^obra-([a-z0-9]+)-quantitativos$/,
    titulo: 'Quantitativos',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Quantitativos', sub: 'Medidas de execução de cada etapa', icone: 'grade', ordem: 35, se: (ctx) => Boolean(ctx.obra && ctx.obra.pacote === true) },
    render: (ctx, obraId) => renderQuantitativos(ctx, obraId, null),
  },
  { padrao: /^obra-([a-z0-9]+)-quantitativos-([a-z0-9]+)$/, titulo: 'Quantitativos', simulado: false, exemplo: false, render: renderQuantitativos },
];
