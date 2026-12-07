// Quantitativos de execução: as medidas de cada etapa que vêm no pacote de conteúdo (m³ de concreto, m² de pintura…).
// Só quantidade e unidade: nada de preço. É para onde a "Consultar a obra" leva um resultado do tipo quantitativo.

import * as dados from '../../dados.js';
import { html, botao, lista, secao, vazio, selo, quantidade } from '../../ui.js';
import { rotaDaObra, contagem, compararTexto } from './comum.js';

function nomeDoLocal(local) {
  if (!local) return '';
  if (local.tipo === 'geral') return 'Toda a obra';
  return local.nome || '';
}

function linhas(etapa) {
  return (Array.isArray(etapa.quantitativos) ? etapa.quantitativos : [])
    .filter((q) => q && typeof q === 'object')
    .map((q) => ({
      titulo: q.descricao || 'Sem descrição',
      sub: q.observacao || '',
      lado: Number.isFinite(q.quantidade) ? quantidade(q.quantidade, q.unidade) : (q.unidade || ''),
      selos: q.origem === 'confirmado' ? selo('confirmado', 'confirmado por projeto') : selo('estimado'),
    }));
}

export async function renderQuantitativos(ctx, obraId, etapaId) {
  ctx.observar(['etapas', 'locais']);
  const [etapas, locais] = await Promise.all([dados.listar('etapas', { obra: obraId }), dados.listar('locais', { obra: obraId })]);
  const localDoId = new Map(locais.map((l) => [l.id, l]));
  const comMedidas = etapas.filter((e) => Array.isArray(e.quantitativos) && e.quantitativos.length);
  const voltar = botao({ rotulo: 'Ver todos os quantitativos', href: `#${rotaDaObra(obraId, 'quantitativos')}`, tipo: 'texto', icone: 'voltar' });

  if (etapaId) {
    const etapa = etapas.find((e) => e.id === etapaId);
    if (!etapa) {
      ctx.mostrar(vazio({ icone: 'trena', titulo: 'Etapa não encontrada', texto: 'Ela pode ter saído desta obra.', acoes: voltar }));
      return;
    }
    const local = nomeDoLocal(localDoId.get(etapa.local));
    const medidas = linhas(etapa);
    ctx.mostrar(html`<div class="pilha conteudo-quantitativos" data-quantitativos-da-etapa="${etapa.id}">
      <header><h2>${etapa.nome || 'Etapa'}</h2>${local ? html`<p class="mudo">${local}</p>` : ''}</header>
      ${medidas.length ? html`${lista(medidas)}${voltar}` : vazio({ icone: 'trena', titulo: 'Esta etapa não tem quantitativos', texto: 'As medidas de execução vêm com o projeto da obra.', acoes: voltar })}
    </div>`);
    return;
  }

  if (!comMedidas.length) {
    ctx.mostrar(vazio({ icone: 'trena', titulo: 'Esta obra não tem quantitativos', texto: 'As medidas de execução de cada etapa vêm com o projeto da obra.', acoes: botao({ rotulo: 'Ver a lista de material', href: `#${rotaDaObra(obraId, 'lista')}`, tipo: 'secundario', icone: 'caderneta' }) }));
    return;
  }
  comMedidas.sort((a, b) => compararTexto(nomeDoLocal(localDoId.get(a.local)), nomeDoLocal(localDoId.get(b.local)))
    || (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || compararTexto(a.nome, b.nome));
  const total = comMedidas.reduce((soma, e) => soma + linhas(e).length, 0);
  ctx.mostrar(html`<div class="pilha conteudo-quantitativos" data-quantitativos>
    <p class="mudo">${contagem(total, 'medida', 'medidas')} em ${contagem(comMedidas.length, 'etapa', 'etapas')}. Só quantidade: o preço fica na lista de material.</p>
    ${comMedidas.map((e) => {
    const local = nomeDoLocal(localDoId.get(e.local));
    return html`<div data-etapa="${e.id}">${secao(local ? `${local} · ${e.nome || 'Etapa'}` : (e.nome || 'Etapa'), lista(linhas(e)))}</div>`;
  })}
  </div>`);
}
