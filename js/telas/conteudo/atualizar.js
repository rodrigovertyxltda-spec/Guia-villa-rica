// "Atualizar o conteúdo da obra": mostra o que entraria de novo do pacote publicado, pede confirmação e mostra o
// resultado. Só acrescenta: nada do que a pessoa já tem muda ou some (nem o preço informado, nem o que ela apagou).
// A gravação é a de js/conteudo.js (atualizarConteudo, em UMA transação, sem gastar Tijolos); a prévia é a mesma
// leitura, sem gravar nada (previaDaAtualizacao).

import * as conteudo from '../../conteudo.js';
import { html, botao, cartao, lista, nota, vazio, confirmar, linhaValor } from '../../ui.js';
import { contagem, compararTexto } from './comum.js';

const NOMES = Object.freeze({
  obras: ['obra nova', 'obras novas'],
  itens: ['item novo na lista de material', 'itens novos na lista de material'],
  projetos: ['projeto novo', 'projetos novos'],
  guias: ['guia novo', 'guias novos'],
  fatos: ['informação nova do projeto', 'informações novas do projeto'],
  locais: ['local novo', 'locais novos'],
  etapas: ['etapa nova', 'etapas novas'],
  projetosCompletados: ['projeto com as páginas que faltavam', 'projetos com as páginas que faltavam'],
  obrasCompletadas: ['obra com as imagens que faltavam', 'obras com as imagens que faltavam'],
});
const ORDEM = ['obras', 'itens', 'projetos', 'guias', 'fatos', 'locais', 'etapas', 'projetosCompletados', 'obrasCompletadas'];

/** As listas da prévia, com o que vai ser completado (páginas, miniatura, imagens e resumo) contado à parte. */
function listasDaPrevia(novos) {
  const completar = novos.completar || { obras: [], projetos: [] };
  return { ...novos, projetosCompletados: completar.projetos, obrasCompletadas: completar.obras };
}

/**
 * O que a atualização acrescentaria agora, sem gravar nada (conteudo.previaDaAtualizacao: a mesma leitura que a
 * atualização usa). O total conta só o que a pessoa reconhece (ORDEM), como o resultado depois de atualizar.
 * @returns {Promise<{situacao: 'novidades'|'em-dia'|'sem-pacote'|'sem-rede'|'invalido'|'erro', novos?: object, obras?: object[], total?: number}>}
 */
async function previa() {
  const p = await conteudo.previaDaAtualizacao();
  if (p.situacao !== 'novidades') return { situacao: p.situacao };
  const novos = listasDaPrevia(p.novos);
  const total = ORDEM.reduce((soma, nome) => soma + (novos[nome] || []).length, 0);
  return { situacao: total ? 'novidades' : 'em-dia', novos, obras: p.obras, total };
}

function nomeDaObra(id, obras, novas) {
  const o = obras.find((x) => x.id === id) || novas.find((x) => x.id === id);
  return o ? (o.nome || o.codigo || 'Obra') : 'Obra';
}

function quadroDaPrevia(p) {
  const { novos, obras } = p;
  const linhas = ORDEM.filter((nome) => (novos[nome] || []).length).map((nome) => {
    const n = novos[nome].length;
    const [um, varios] = NOMES[nome];
    return linhaValor(n === 1 ? um : varios, String(n));
  });
  // Onde entra cada coisa: por obra, para a pessoa reconhecer.
  const porObra = new Map();
  const daObra = (id) => {
    if (!porObra.has(id)) porObra.set(id, { itens: 0, projetos: [], guias: [], paginas: 0, imagens: false });
    return porObra.get(id);
  };
  for (const nome of ['itens', 'projetos', 'guias']) {
    for (const doc of novos[nome] || []) {
      if (novos.obras.some((o) => o.id === doc.obra)) continue; // obra nova entra inteira
      const lugar = daObra(doc.obra);
      if (nome === 'itens') lugar.itens += 1;
      if (nome === 'projetos') lugar.projetos.push(doc.codigo || doc.titulo || 'projeto');
      if (nome === 'guias') lugar.guias.push(doc.titulo || 'guia');
    }
  }
  for (const projeto of novos.projetosCompletados || []) daObra(projeto.obra).paginas += 1;
  for (const obra of novos.obrasCompletadas || []) daObra(obra.id).imagens = true;
  const detalhes = [];
  for (const o of [...novos.obras].sort((a, b) => compararTexto(a.nome, b.nome))) {
    const itens = (novos.itens || []).filter((i) => i.obra === o.id).length;
    detalhes.push({ titulo: o.nome || o.codigo || 'Obra nova', sub: `obra nova · ${contagem(itens, 'item', 'itens')}`, icone: 'obra' });
  }
  for (const [obraId, l] of porObra) {
    const partes = [];
    if (l.itens) partes.push(contagem(l.itens, 'item novo', 'itens novos'));
    if (l.projetos.length) partes.push(`projetos ${l.projetos.join(', ')}`);
    if (l.guias.length) partes.push(`guias: ${l.guias.join(', ')}`);
    if (l.paginas) partes.push(`${contagem(l.paginas, 'projeto', 'projetos')} com as páginas que faltavam`);
    if (l.imagens) partes.push('imagens e resumo que faltavam');
    detalhes.push({ titulo: nomeDaObra(obraId, obras, novos.obras), sub: partes.join(' · '), icone: 'obra' });
  }
  return html`<div class="pilha" data-previa>
    ${cartao({ titulo: 'O que entra de novo', conteudo: html`<div data-contagens>${linhas}</div>` })}
    ${detalhes.length ? lista(detalhes) : ''}
    ${nota({ tipo: 'info', titulo: 'Só acrescenta.', texto: 'Nada do que você já tem muda ou some: preço informado, pedidos, fotos, andamento e o que você apagou ficam como estão. Não gasta Tijolos do app.' })}
    ${botao({ rotulo: 'Atualizar o conteúdo da obra', acao: 'confirmar-atualizacao', largo: true, icone: 'baixar' })}
  </div>`;
}

function quadroDoResultado(r) {
  if (r.situacao === 'atualizado') {
    const porColecao = r.porColecao || {};
    const linhas = ORDEM.filter((nome) => porColecao[nome]).map((nome) => {
      const [um, varios] = NOMES[nome];
      return linhaValor(porColecao[nome] === 1 ? um : varios, String(porColecao[nome]));
    });
    // Conta como a prévia (obras, itens, projetos, guias, informações, locais e etapas), não os registros por dentro.
    const entraram = r.novos ? ORDEM.reduce((soma, nome) => soma + (porColecao[nome] || 0), 0) : 0;
    return html`<div class="pilha" data-resultado-da-atualizacao="atualizado">
      ${nota({ tipo: 'ok', titulo: 'Conteúdo atualizado.', texto: entraram ? `Entraram ${contagem(entraram, 'novidade', 'novidades')}.` : 'Não havia nada novo: o conteúdo já estava em dia.' })}
      ${linhas.length ? cartao({ titulo: 'O que entrou', conteudo: html`<div data-contagens>${linhas}</div>` }) : ''}
      ${botao({ rotulo: 'Ir para as minhas obras', href: '#inicio', tipo: 'secundario', largo: true })}
    </div>`;
  }
  const textos = {
    'sem-rede': 'Sem internet agora. Tente de novo quando a rede voltar.',
    'sem-pacote': 'Esta conta não recebeu conteúdo de obra para atualizar.',
    invalido: 'O conteúdo publicado tem um problema e não foi usado. Nada mudou aqui.',
    erro: 'Não deu para atualizar agora. Nada mudou. Tente de novo mais tarde.',
  };
  return html`<div class="pilha" data-resultado-da-atualizacao="${r.situacao}">
    ${nota({ tipo: 'alerta', texto: textos[r.situacao] || textos.erro })}
    ${botao({ rotulo: 'Tentar de novo', acao: 'conferir-de-novo', tipo: 'secundario', largo: true })}
  </div>`;
}

export async function renderAtualizar(ctx) {
  const p = await previa();
  let corpo;
  if (p.situacao === 'sem-pacote') {
    ctx.mostrar(vazio({ icone: 'obra', titulo: 'Nada para atualizar', texto: 'Esta conta não recebeu conteúdo de obra. As obras que você cria pelo app não mudam por aqui.', acoes: botao({ rotulo: 'Ir para as minhas obras', href: '#inicio', tipo: 'secundario' }) }));
    return;
  }
  if (p.situacao === 'novidades') corpo = quadroDaPrevia(p);
  else if (p.situacao === 'em-dia') {
    corpo = html`<div class="pilha" data-em-dia>${nota({ tipo: 'ok', titulo: 'Está em dia.', texto: 'O conteúdo da obra neste aparelho é o mesmo do publicado.' })}
      ${botao({ rotulo: 'Ir para as minhas obras', href: '#inicio', tipo: 'secundario', largo: true })}</div>`;
  } else corpo = quadroDoResultado(p);

  ctx.mostrar(html`<div class="pilha conteudo-atualizar" data-atualizar-conteudo="${p.situacao}">
    <p class="mudo">O projeto publicado pode ganhar obras, itens, pranchas, guias e informações novas. Aqui você vê o que entra antes de atualizar. Projeto sem páginas e obra sem imagens recebem as do publicado.</p>
    <div data-lugar-da-atualizacao>${corpo}</div>
  </div>`);

  const lugar = ctx.raiz.querySelector('[data-lugar-da-atualizacao]');
  ctx.acoes({
    'confirmar-atualizacao': async () => {
      const quantas = p.total || 0;
      const ok = await confirmar({
        titulo: 'Atualizar o conteúdo da obra?',
        texto: `Entram ${contagem(quantas, 'novidade', 'novidades')}. Nada do que você já tem muda ou some.`,
        sim: 'Atualizar',
        nao: 'Agora não',
      });
      if (!ok) return;
      const r = await conteudo.atualizarConteudo();
      if (!ctx.raiz.isConnected) return;
      lugar.innerHTML = quadroDoResultado(r).toString();
      ctx.raiz.querySelector('[data-atualizar-conteudo]').dataset.atualizarConteudo = r.situacao;
    },
    'conferir-de-novo': () => ctx.atualizar(),
  });
}
