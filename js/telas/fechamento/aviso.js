// Aviso do fechamento (seção 6.2: simulado nesta entrega). É um cartão dentro do app, calculado quando a tela abre
// (seção 7.1, lembretes): aparece no dia e na hora que o titular escolheu (padrão: sexta, 16h) e volta nos dias
// seguintes (sábado, segunda…) até alguém fechar. Não há notificação do sistema.
// Só aparece para quem pode fechar a semana (titular e consultor), mesmo sem saldo: a lista abre sem custo.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import { deveAvisarFechamento } from '../../nucleo/fechamento.js';
import { html, cartao, botao, selo } from '../../ui.js';
import { agoraNoAparelho, rotaDoFechamento, textoDoDia } from './comum.js';

/**
 * Cartão "Fechar a semana" para a tela inicial e para o Resumo da obra, ou '' quando não é hora (ou quando quem está
 * agindo não fecha a semana). A obra do pacote só entra depois do primeiro lançamento (pedido, compra, presença ou foto).
 * @param {object} ctx contexto da tela (não é usado para a permissão: ela é conferida na obra, com quem está agindo)
 * @param {object} obra a obra (documento)
 * @returns {Promise<import('../../ui.js').Trecho|string>}
 */
export async function cartaoDoFechamento(ctx, obra) {
  const o = obra || (ctx && ctx.obra);
  if (!o || o.removido || o.situacao === 'fechada') return '';
  const d = await permissoes.podeFazer('fecharSemana', { obra: o.id });
  // Sem saldo a pessoa continua podendo abrir a lista: o aviso aparece do mesmo jeito.
  if (!d.ok && d.motivo !== 'tijolos' && d.motivo !== 'primeira-compra') return '';
  const daObra = (colecao) => dados.listar(colecao, { obra: o.id });
  const fechamentos = await daObra('fechamentos');
  let lancamentos;
  // Obra do pacote: conta do primeiro lançamento. Obra de exemplo: os lançamentos dela vêm com datas de antes do
  // carregamento e contam como o começo dela (nucleo/fechamento.js, diaDoComecoDaObra).
  if (o.pacote === true || o.exemplo === true) {
    const [pedidos, compras, presencas, fotos] = await Promise.all(['pedidos', 'compras', 'presencas', 'fotos'].map(daObra));
    lancamentos = { pedidos, compras, presencas, fotos };
  }
  const r = deveAvisarFechamento(o, fechamentos.filter((f) => !f.removido), agoraNoAparelho(), lancamentos);
  if (!r.avisar) return '';
  const titulo = r.atrasado ? 'A semana ainda não foi fechada' : 'Hoje é dia de fechar a semana';
  const texto = r.atrasado
    ? `A semana de ${textoDoDia(r.diaMarcado)} está aberta. Veja o que falta e atualize a planilha.`
    : 'Veja o que falta e atualize a planilha da semana.';
  return html`<div class="fechamento-aviso" data-aviso-de-fechamento="${o.id}" data-atrasado="${r.atrasado ? 'sim' : 'nao'}">${cartao({
    destaque: true,
    titulo,
    sub: o.nome || 'Obra',
    selos: selo('simulacao', 'aviso só no app'),
    conteudo: html`<p>${texto}</p>`,
    rodape: botao({ rotulo: 'Fechar a semana', href: `#${rotaDoFechamento(o.id)}`, icone: 'calendario', largo: true }),
  })}</div>`;
}
