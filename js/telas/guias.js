// Guias: textos de execução da obra que vêm no pacote de conteúdo (um por assunto), para ler na obra.
// O texto do pacote fica texto: nada dele vira HTML. As referências a projetos viram atalhos para as pranchas.

import * as dados from '../dados.js';
import { html, botao, lista, secao, vazio, nota, cartao } from '../ui.js';
import {
  rotaDaObra, contagem, compararTexto, projetosDaObra, codigosCitados, fatosDaObra, paragrafos, comeco,
} from './conteudo/comum.js';
import { textoDoFato } from '../nucleo/conteudo.js';

async function guiasDaObra(obraId) {
  const guias = await dados.listar('guias', { obra: obraId });
  return guias.sort((a, b) => compararTexto(a.titulo, b.titulo));
}

async function renderGuias(ctx, obraId) {
  ctx.observar(['guias']);
  const guias = await guiasDaObra(obraId);
  if (!guias.length) {
    ctx.mostrar(vazio({
      icone: 'colher',
      titulo: 'Esta obra não tem guias',
      texto: 'Os guias de execução vêm com o projeto da obra. Para achar uma informação, use "Consultar a obra".',
      acoes: botao({ rotulo: 'Consultar a obra', href: `#${rotaDaObra(obraId, 'consulta')}`, tipo: 'secundario', icone: 'lupa' }),
    }));
    return;
  }
  ctx.mostrar(html`<div class="pilha conteudo-guias" data-guias>
    <p class="mudo" data-contagem-de-guias>${contagem(guias.length, 'guia de execução', 'guias de execução')}. Cada guia junta o que importa de um assunto da obra.</p>
    ${lista(guias.map((g) => ({
    titulo: g.titulo || 'Guia sem título',
    sub: comeco(g.texto),
    icone: 'lista',
    href: `#${rotaDaObra(obraId, 'guia', g.id)}`,
    dados: { guia: g.id },
  })))}
    ${botao({ rotulo: 'Consultar a obra', href: `#${rotaDaObra(obraId, 'consulta')}`, tipo: 'texto', icone: 'info' })}
  </div>`);
}

async function renderGuia(ctx, obraId, guiaId) {
  const guia = dados.idValido(guiaId) ? await dados.ler('guias', guiaId) : null;
  if (!guia || guia.removido || guia.obra !== obraId) {
    ctx.mostrar(vazio({
      icone: 'colher',
      titulo: 'Guia não encontrado',
      texto: 'Ele pode ter saído desta obra.',
      acoes: botao({ rotulo: 'Ver os guias da obra', href: `#${rotaDaObra(obraId, 'guias')}`, tipo: 'secundario' }),
    }));
    return;
  }
  const [projetos, fatos] = await Promise.all([projetosDaObra(obraId), dados.listar('fatos')]);
  const citados = codigosCitados(guia.referencias, projetos);
  const codigos = new Set(citados.map((p) => p.codigo));
  // Informações do projeto ligadas às pranchas que o guia cita (os "fatos" do pacote).
  const ligados = fatosDaObra(fatos, obraId).filter((f) => Array.isArray(f.projetos) && f.projetos.some((c) => codigos.has(c)));
  const texto = paragrafos(guia.texto);

  ctx.mostrar(html`<article class="pilha conteudo-guia" data-guia="${guia.id}">
    <header><h2 data-titulo-do-guia>${guia.titulo || 'Guia sem título'}</h2></header>
    <div class="guia-texto" data-texto-do-guia>${texto.length ? texto.map((p) => html`<p>${p}</p>`) : html`<p class="mudo">Este guia veio sem texto.</p>`}</div>
    ${citados.length ? secao('Projetos citados', lista(citados.map((p) => ({
    titulo: [p.codigo, p.titulo].filter(Boolean).join(' · '),
    sub: p.disciplinaNome || p.disciplina || '',
    icone: 'documento',
    href: `#${rotaDaObra(obraId, 'projeto', p.id)}`,
    dados: { projeto: p.id },
  })))) : (guia.referencias ? cartao({ titulo: 'Referências', conteudo: html`<p data-referencias>${guia.referencias}</p>` }) : '')}
    ${ligados.length ? secao('Informações do projeto', html`<ul class="guia-fatos" data-fatos-do-guia>${ligados.map((f) => html`<li>${textoDoFato(f.texto)}</li>`)}</ul>`) : ''}
    ${nota({ tipo: 'info', texto: 'Este texto veio do projeto da obra. Em dúvida, confira na prancha ou com o profissional responsável.' })}
    ${botao({ rotulo: 'Ver os guias da obra', href: `#${rotaDaObra(obraId, 'guias')}`, tipo: 'texto', icone: 'voltar' })}
  </article>`);
}

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-guias$/,
    titulo: 'Guias',
    simulado: false,
    exemplo: false,
    // Os guias vêm só no pacote de conteúdo: nas outras obras a entrada nem aparece (a rota abre com o recado).
    menu: { rotulo: 'Guias', sub: 'Guias de execução do projeto', icone: 'colher', ordem: 36, se: (ctx) => Boolean(ctx.obra && ctx.obra.pacote === true) },
    render: renderGuias,
  },
  { padrao: /^obra-([a-z0-9]+)-guia-([a-z0-9]+)$/, titulo: 'Guia', simulado: false, exemplo: false, render: renderGuia },
];
