// Obras em que trabalho: para quem é profissional nas obras de outros titulares. Uma lista só, de vários clientes.

import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import { html, botao, etiqueta, lista, secao, vazio } from '../../ui.js';
import { papelEDisciplinas, participa } from './regras.js';

/** Linhas da lista: obra, cliente (o titular), papel e disciplinas, cidade/UF. Em ordem de cliente e de obra. */
export async function obrasEmQueTrabalho() {
  const conta = await sessao.contaAtiva();
  if (!conta) return [];
  const { trabalho } = await sessao.obrasDaConta();
  const linhas = [];
  for (const { obra } of trabalho) {
    const membros = await dados.listar('membros', { obra: obra.id, onde: (m) => m.conta === conta.id && participa(m) });
    const membro = membros[0] || null;
    if (!membro) continue;
    const titular = obra.titular ? await dados.ler('contas', obra.titular) : null;
    linhas.push({ obra, membro, cliente: (titular && !titular.removido && titular.nome) || 'Cliente sem nome' });
  }
  return linhas.sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR') || String(a.obra.nome || '').localeCompare(String(b.obra.nome || ''), 'pt-BR'));
}

export async function renderTrabalho(ctx) {
  ctx.observar(['obras', 'membros', 'contas']);
  const linhas = await obrasEmQueTrabalho();
  if (!linhas.length) {
    ctx.mostrar(vazio({
      icone: 'martelo',
      titulo: 'Nenhuma obra de outra pessoa ainda',
      texto: 'Quando um titular convidar você para uma obra, ela aparece aqui, junto com as obras dos outros clientes.',
      acoes: botao({ rotulo: 'Ir para o início', href: '#inicio', tipo: 'secundario' }),
    }));
    return;
  }
  ctx.mostrar(html`<div class="pilha pessoas" data-obras-em-que-trabalho>
    ${secao('Obras em que trabalho', lista(linhas.map(({ obra, membro, cliente }) => ({
      titulo: obra.nome || 'Obra sem nome',
      sub: [`cliente: ${cliente}`, papelEDisciplinas(membro), [obra.cidade, obra.uf].filter(Boolean).join('/')].filter(Boolean).join(' · '),
      selos: obra.situacao === 'fechada' ? [etiqueta('fechada')] : [],
      icone: 'obra',
      href: `#obra-${obra.id}`,
      dados: { obra: obra.id },
    }))), html`<span class="mudo" data-quantas>${linhas.length}</span>`)}
  </div>`);
}
