// Pessoas da obra: a lista (titular primeiro), o botão de convidar e o "ver como" de cada pessoa.

import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import { html, aviso, botao, celular, etiqueta, lista, nota, secao } from '../../ui.js';
import { parteLigada } from '../../instalacao.js';
import { ordenarMembros, papelEDisciplinas, participa, situacaoDe, soAPropriaEquipe } from './regras.js';
import {
  OBSERVADAS, etiquetaDaSituacao, gereAsPessoas, meuMembroId, podeVerCelular, podeVerPessoa, rotaDaPessoa, rotaDoConvidar,
  selosDeSimulacao, titularDeVerdade,
} from './comum.js';

/** Linha da lista para uma pessoa. */
function linha(ctx, membro, contas) {
  const eu = Boolean(membro.id) && membro.id === meuMembroId(ctx);
  const conta = membro.conta ? contas.get(membro.conta) : null;
  const nome = membro.nome || (conta && conta.nome) || 'Sem nome';
  const mostrarCelular = podeVerCelular(ctx, membro) && membro.celular;
  const sub = [papelEDisciplinas(membro), mostrarCelular ? celular(membro.celular) : ''].filter(Boolean).join(' · ');
  return {
    titulo: nome,
    sub,
    selos: [etiquetaDaSituacao(membro), eu ? etiqueta('você') : '', ...selosDeSimulacao(membro)].filter(Boolean),
    avatar: nome,
    avatarGrupo: 'mais',
    href: membro.id && podeVerPessoa(ctx, membro) ? `#${rotaDaPessoa(ctx.obraId, membro.id)}` : undefined,
    dados: { membro: membro.id || 'titular', papel: membro.papel, situacao: situacaoDe(membro) },
  };
}

export async function renderPessoas(ctx, obraId) {
  ctx.observar(OBSERVADAS);
  const membros = await dados.listar('membros', { obra: obraId });
  const contas = new Map();
  for (const id of new Set(membros.map((m) => m.conta).filter(Boolean).concat(ctx.obra.titular ? [ctx.obra.titular] : []))) {
    const conta = await dados.ler('contas', id);
    if (conta) contas.set(id, conta);
  }
  // Obra sem o cadastro do titular em "membros": o titular continua aparecendo, em primeiro.
  const todos = [...membros];
  if (!todos.some((m) => m.papel === 'titular' && participa(m))) {
    const conta = contas.get(ctx.obra.titular) || null;
    todos.push({ id: null, obra: obraId, conta: conta ? conta.id : null, nome: (conta && conta.nome) || 'Titular', celular: '', papel: 'titular', situacao: 'ativo' });
  }
  const gestor = gereAsPessoas(ctx);
  const naObra = ordenarMembros(todos.filter((m) => situacaoDe(m) !== 'removido'));
  const cortados = gestor ? ordenarMembros(todos.filter((m) => situacaoDe(m) === 'removido')) : [];
  const podeConvidar = ctx.pode('convidar');
  const permissao = ctx.permissao('convidar');

  let convidar = '';
  if (podeConvidar) {
    // Seção 5.3: quem convida qualquer papel chama o próprio profissional ou escolhe um da rede (a busca, 'profissionais';
    // no perfil, "Chamar para a obra" cria o convite pelo mesmo caminho). Fora do MVP: só com a chave 'rede' ligada.
    const daRede = parteLigada('rede') && !soAPropriaEquipe(ctx.papel);
    convidar = html`<div class="acoes">${botao({ rotulo: 'Convidar pessoa', href: `#${rotaDoConvidar(obraId)}`, icone: 'enviar', largo: true })}
      ${daRede ? botao({ rotulo: 'Escolher da rede', href: '#profissionais', icone: 'lupaPessoa', tipo: 'secundario', largo: true, dados: { caminho: 'rede' } }) : ''}
      <p class="explica">O convite sai pelo WhatsApp. O link leva só um código sorteado e o papel.</p></div>`;
  } else if (permissao.motivo === 'obra-fechada' && (ctx.papel === 'titular' || ctx.papel === 'consultor')) {
    convidar = nota({ tipo: 'info', texto: permissao.texto });
  } else if (ctx.papel === 'construtor') {
    convidar = nota({ tipo: 'info', texto: 'Para convidar pessoas da sua equipe, peça ao titular para ligar "Convidar pessoas" para você.' });
  }

  let verComo = '';
  if (titularDeVerdade(ctx)) {
    const pessoas = (await sessao.pessoasDaObra(obraId)).filter((p) => !p.eu);
    if (pessoas.length) {
      verComo = html`<div data-ver-como-lista>${secao('Ver o app como', html`<p class="explica">O que fizer assim fica marcado como "simulado neste aparelho".</p>
        ${lista(pessoas.map((p) => ({ titulo: p.rotulo, icone: 'olho', acao: 'ver-como', dados: { id: p.membro.id } })))}`)}</div>`;
    }
  }

  ctx.mostrar(html`<div class="pilha pessoas" data-pessoas>
    ${convidar}
    <div data-na-obra>${secao('Na obra', lista(naObra.map((m) => linha(ctx, m, contas))), html`<span class="mudo" data-quantas>${naObra.length}</span>`)}</div>
    ${cortados.length ? html`<div data-cortados>${secao('Acesso cortado', html`<p class="mudo">Não participam mais da obra. O que fizeram continua no histórico, com o nome.</p>${lista(cortados.map((m) => linha(ctx, m, contas)))}`)}</div>` : ''}
    ${verComo}
    ${gestor ? '' : html`<p class="mudo pequeno">Quem ajusta o que cada pessoa pode é o titular.</p>`}
  </div>`);

  ctx.acoes({
    'ver-como': async (el) => {
      if (!titularDeVerdade(ctx)) return;
      const ok = await sessao.verComoPessoa(obraId, el.dataset.id);
      if (!ok) {
        aviso('Essa pessoa não está mais na obra.', { tipo: 'erro' });
        return;
      }
      ctx.ir(`obra-${obraId}`);
    },
  });
}
