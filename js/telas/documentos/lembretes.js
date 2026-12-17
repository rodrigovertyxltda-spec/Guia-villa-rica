// Cartões de lembrete da documentação (seções 5.2 e 7.1): calculados quando a tela abre, aparecem na data que a
// pessoa digitou e depois dela, até ela marcar "visto" ou mudar a situação do passo.
// A integração põe estes cartões na tela inicial (todas as obras da conta) e no Resumo da obra (só aquela obra).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import { emEstimativa } from '../../nucleo/fase.js';
import { html, botao, cartao, aviso, data as dataNaTela } from '../../ui.js';
import { lembreteDeHoje, registroDoPasso } from './regras.js';
import { ACAO_DOCUMENTOS, baseDaDocumentacao, rotaDosDocumentos } from './comum.js';

/**
 * Os lembretes de hoje: [{ obra, doc, passo }]. Só de obra ativa e iniciada (obra fechada é arquivo; a estimativa ainda
 * não começou) e só para quem cuida da documentação daquela obra (titular e consultor; para os outros papéis o
 * lembrete seria só barulho).
 * @param {string|null} obraId uma obra só (Resumo) ou null para todas as obras da conta (tela inicial)
 */
export async function lembretesDeHoje(obraId = null) {
  const hoje = tempo.diaLocal();
  let obras;
  if (obraId) {
    const obra = await dados.ler('obras', obraId);
    obras = obra && !obra.removido ? [obra] : [];
  } else {
    const { minhas, trabalho } = await sessao.obrasDaConta();
    obras = [...minhas, ...trabalho.map((t) => t.obra)];
  }
  // A estimativa fica de fora (js/nucleo/fase.js): a documentação é da obra iniciada.
  obras = obras.filter((o) => o && o.situacao !== 'fechada' && !emEstimativa(o));
  if (!obras.length) return [];
  const base = await baseDaDocumentacao();
  const saida = [];
  for (const obra of obras) {
    const docs = await dados.listar('documentos', { obra: obra.id });
    const devidos = (base.passos || [])
      .map((passo) => ({ passo, doc: registroDoPasso(docs, passo.tipo) }))
      .filter((x) => lembreteDeHoje(x.doc, hoje));
    if (!devidos.length) continue;
    if (!(await permissoes.podeFazer(ACAO_DOCUMENTOS, { obra: obra.id })).ok) continue;
    for (const x of devidos) saida.push({ obra, ...x });
  }
  return saida;
}

/**
 * Cartões de lembrete para pôr na tela (a integração chama na tela inicial e no Resumo).
 * Liga sozinho o botão "Visto" (ctx.acoes) e redesenha quando a documentação muda (ctx.observar).
 * @param {object} ctx contexto da tela (js/app.js); ctx.obraId decide se é uma obra ou todas
 * @returns {Promise<import('../../ui.js').Trecho|string>} os cartões, ou '' quando não há lembrete hoje
 */
export async function cartoesDeLembrete(ctx) {
  if (ctx && typeof ctx.observar === 'function') ctx.observar(['documentos']);
  const lista = await lembretesDeHoje(ctx && ctx.obraId ? ctx.obraId : null);
  if (ctx && typeof ctx.acoes === 'function') {
    ctx.acoes({
      'lembrete-visto': async (el) => {
        const { obra, doc } = el.dataset;
        if (!dados.idValido(obra) || !dados.idValido(doc)) return;
        const d = await permissoes.podeFazer(ACAO_DOCUMENTOS, { obra });
        if (!d.ok) {
          aviso(d.texto || 'Você não pode mudar a documentação desta obra.', { tipo: 'erro' });
          return;
        }
        const atual = await dados.ler('documentos', doc);
        if (!atual || atual.obra !== obra) return;
        await dados.alterar('documentos', doc, (x) => ({ ...x, lembreteVisto: x.lembrarEm || null }));
        aviso('Lembrete marcado como visto.', { tipo: 'ok' });
        if (typeof ctx.atualizar === 'function') ctx.atualizar();
      },
    });
  }
  if (!lista.length) return '';
  const variasObras = new Set(lista.map((l) => l.obra.id)).size > 1 || !(ctx && ctx.obraId);
  return html`<div class="pilha-p documentos-lembretes" data-lembretes>${lista.map(({ obra, doc, passo }) => html`<div data-lembrete="${doc.id}" data-lembrete-tipo="${passo.tipo}">${cartao({
    titulo: `Lembrete: ${passo.nome}`,
    sub: [variasObras ? obra.nome : '', `Data escolhida: ${dataNaTela(doc.lembrarEm)}`].filter(Boolean).join(' · '),
    destaque: true,
    rodape: html`<div class="documentos-botoes">
      ${botao({ rotulo: 'Ver a documentação', href: `#${rotaDosDocumentos(obra.id)}`, tipo: 'secundario', icone: 'pasta' })}
      ${botao({ rotulo: 'Visto', acao: 'lembrete-visto', tipo: 'texto', icone: 'certo', dados: { obra: obra.id, doc: doc.id } })}
    </div>`,
  })}</div>`)}</div>`;
}
