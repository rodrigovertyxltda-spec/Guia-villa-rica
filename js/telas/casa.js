// Casa: o conjunto de obras de uma casa (no pacote de conteúdo, o empreendimento), com as obras em ordem e o quadro
// geral do cronograma previsto (desembolso previsto mês a mês e frentes de serviço), quando existem. Só percentual.
// Também o cronograma previsto de cada obra do pacote (js/telas/conteudo/previsto.js) e a tela
// "Atualizar o conteúdo da obra" (js/telas/conteudo/atualizar.js).
// Marco 3: a memória da casa (js/telas/vida/memoria.js): projetos finais, fotos de canos e fios, notas e garantias
// de todas as obras da casa, e o caminho para abrir obra nova na mesma casa.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import * as tempo from '../tempo.js';
import * as conteudo from '../conteudo.js';
import { previstoDaObra, realizadoDaObra, comparativoDoMes } from '../nucleo/conteudo.js';
import { html, botao, cartao, lista, secao, vazio, nota, etiqueta, mes } from '../ui.js';
import { contagem, compararTexto, pct } from './conteudo/comum.js';
import { numerosDoGrafico, blocoDoGrafico, ligarGrafico } from './conteudo/grafico.js';
import { renderPrevisto, desembolsoDaCasa, frentesDaCasa, listaDeFrentes, ROTULOS_DA_CASA, SITUACAO } from './conteudo/previsto.js';
import { renderAtualizar } from './conteudo/atualizar.js';
import { memoriaDaCasa } from './vida/memoria.js';
import { emEstimativa } from '../nucleo/fase.js';

function emOrdem(obras) {
  const ordem = (o) => (Number.isFinite(o.ordem) ? o.ordem : Number.MAX_SAFE_INTEGER);
  return [...obras].sort((a, b) => ordem(a) - ordem(b) || compararTexto(a.nome, b.nome));
}

async function renderCasa(ctx, casaId) {
  ctx.observar(['casas', 'obras', 'etapas', 'documentos']);
  const [casa, { minhas, trabalho }] = await Promise.all([
    dados.idValido(casaId) ? dados.ler('casas', casaId) : null,
    sessao.obrasDaConta(),
  ]);
  // Só as obras desta casa em que a pessoa está (como titular ou convidada).
  const vistas = new Map();
  for (const o of [...minhas, ...trabalho.map((t) => t.obra)]) if (o.casa === casaId && !vistas.has(o.id)) vistas.set(o.id, o);
  const obras = emOrdem([...vistas.values()]);
  if (!casa || casa.removido || !obras.length) {
    ctx.mostrar(vazio({
      icone: 'chaveDaCasa',
      titulo: 'Casa não encontrada',
      texto: 'Ela pode ter sido apagada deste aparelho, ou você não participa de nenhuma obra dela.',
      acoes: botao({ rotulo: 'Ir para as minhas obras', href: '#inicio', tipo: 'secundario' }),
    }));
    return;
  }
  const mesDeHoje = tempo.mesLocal();
  const etapasPorObra = await Promise.all(obras.map((o) => dados.listar('etapas', { obra: o.id })));
  const linhas = obras.map((o, i) => {
    const etapas = etapasPorObra[i];
    const temPrevisto = previstoDaObra(o).length > 0;
    const c = temPrevisto ? comparativoDoMes(o, etapas, mesDeHoje) : null;
    const andamento = `realizado ${pct(realizadoDaObra(etapas))}`;
    const situacao = c && SITUACAO[c.situacao];
    // Estimativa primeiro (js/nucleo/fase.js): a obra que ainda é só estimativa não tem andamento; leva a etiqueta.
    if (emEstimativa(o)) {
      return {
        titulo: o.nome || 'Estimativa sem nome',
        sub: 'A obra ainda não começou',
        selos: [etiqueta('estimativa')],
        icone: 'calculadora',
        href: `#obra-${o.id}`,
        dados: { obra: o.id, estimativa: '' },
      };
    }
    return {
      titulo: o.nome || 'Obra sem nome',
      sub: c ? `previsto até este mês ${pct(c.previsto)} · ${andamento}` : andamento,
      selos: [situacao ? etiqueta(situacao.texto, situacao.tom) : '', o.situacao === 'fechada' ? etiqueta('fechada') : ''],
      icone: 'obra',
      href: `#obra-${o.id}`,
      dados: { obra: o.id },
    };
  });

  const desembolso = desembolsoDaCasa(casa);
  const frentes = frentesDaCasa(casa, mesDeHoje);
  const todas = etapasPorObra.flat();
  const numeros = desembolso.length ? numerosDoGrafico(desembolso, realizadoDaObra(todas), mesDeHoje) : null;
  const podeAtualizar = casa.pacote === true && obras.some((o) => o.titular === (ctx.conta && ctx.conta.id));
  const novidade = podeAtualizar && conteudo.estado().atualizacao;
  const lugar = [casa.endereco, [casa.cidade, casa.uf].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
  const memoria = await memoriaDaCasa(ctx, casa, obras);

  ctx.mostrar(html`<div class="pilha conteudo-casa" data-casa="${casa.id}">
    <header>
      <h2 data-nome-da-casa>${casa.nome || 'Casa'}</h2>
      ${lugar ? html`<p class="mudo">${lugar}</p>` : ''}
    </header>
    ${novidade ? html`<div data-conteudo-novo>${nota({ tipo: 'info', titulo: 'Tem conteúdo novo da obra.', texto: 'Veja o que entra antes de atualizar.' })}</div>` : ''}
    <div data-obras-da-casa>${secao('Obras', lista(linhas), html`<span class="mudo pequeno">${contagem(obras.length, 'obra', 'obras')}</span>`)}</div>
    ${numeros ? cartao({
    titulo: 'Quadro geral: desembolso previsto',
    sub: `Percentual do total da casa, de ${mes(desembolso[0].mes)} a ${mes(desembolso[desembolso.length - 1].mes)}`,
    conteudo: html`${blocoDoGrafico(numeros, ROTULOS_DA_CASA, 'casa')}
      <p class="mudo pequeno">O andamento de hoje é a média das etapas de todas as obras desta casa. Só percentual: nenhum valor em reais.</p>`,
  }) : ''}
    ${frentes.length ? html`<div data-frentes>${secao('Frentes de serviço', html`<p class="mudo">Quanto de cada frente está previsto em cada mês.</p>${listaDeFrentes(frentes, mesDeHoje)}`)}</div>` : ''}
    ${podeAtualizar ? botao({ rotulo: novidade ? 'Ver o conteúdo novo da obra' : 'Conferir se tem conteúdo novo', href: '#conteudo-atualizar', tipo: novidade ? 'primario' : 'texto', icone: 'recarregar', largo: Boolean(novidade) }) : ''}
    ${memoria}
  </div>`);

  const grafico = ctx.raiz.querySelector('[data-grafico=casa]');
  if (grafico && numeros) ctx.aoSair(ligarGrafico(grafico, numeros, ROTULOS_DA_CASA));
  if (podeAtualizar) {
    ctx.aoSair(conteudo.aoMudar(() => { if (ctx.raiz.isConnected) ctx.atualizar(); }));
  }
}

export const rotas = [
  {
    padrao: /^casa-([a-z0-9]+)$/,
    titulo: 'Casa',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Memória da casa', sub: 'Projetos, fotos, notas e garantias', icone: 'chaveDaCasa', ordem: 70, rota: (obra) => (obra.casa ? `casa-${obra.casa}` : null) },
    render: renderCasa,
  },
  {
    padrao: /^obra-([a-z0-9]+)-previsto$/,
    titulo: 'Previsto',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Cronograma previsto', sub: 'Previsto × realizado, mês a mês', icone: 'curva', ordem: 5.5, se: (ctx) => Boolean(ctx.obra && previstoDaObra(ctx.obra).length) },
    render: renderPrevisto,
  },
  { padrao: /^conteudo-atualizar$/, titulo: 'Conteúdo novo', simulado: false, exemplo: false, render: renderAtualizar },
];
