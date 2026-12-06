// Fechamento de sexta (seção 5.8): a lista do que falta, "Atualizar planilha" (a cópia congelada numerada e o
// relatório da semana em PDF), as semanas fechadas e o dia e a hora do fechamento.
// O cartão do aviso (cartaoDoFechamento) é exportado para a tela inicial e para o Resumo da obra.

import * as dados from '../dados.js';
import { renderFechamento } from './fechamento/lista.js';
import { renderSemana, relatorioDaSemana } from './fechamento/semana.js';
import { renderDia } from './fechamento/dia.js';
import { quemE } from './fechamento/comum.js';

export { cartaoDoFechamento } from './fechamento/aviso.js';
export { rotaDoFechamento, rotaDaSemana } from './fechamento/comum.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-fechamento$/,
    titulo: 'Fechar a semana',
    simulado: false,
    exemplo: 'obra',
    menu: {
      rotulo: 'Fechar a semana',
      sub: 'O que falta, cópia da planilha e relatório',
      icone: 'calendario',
      ordem: 10,
      se: (ctx) => quemE(ctx).prepara,
      // Obra fechada: a tela só mostra as semanas fechadas, para consulta.
      noArquivo: { rotulo: 'Semanas fechadas', sub: 'Cópias da planilha e relatórios de cada semana' },
    },
    render: renderFechamento,
  },
  { padrao: /^obra-([a-z0-9]+)-semana-([a-z0-9]+)$/, titulo: 'Semana fechada', simulado: false, exemplo: 'obra', render: renderSemana },
  { padrao: /^obra-([a-z0-9]+)-fechamento-dia$/, titulo: 'Dia do fechamento', simulado: false, exemplo: false, render: renderDia },
];

/** A semana pedida, ou a última fechada da obra. */
async function semanaDoDocumento(o) {
  const obraId = typeof o === 'string' ? o : (o && (o.obraId || (o.obra && o.obra.id) || o.id));
  if (o && typeof o === 'object' && o.semana) return { obraId, semana: o.semana };
  const fechados = (await dados.listar('fechamentos', { obra: obraId })).filter((f) => !f.removido);
  const ultimo = fechados.sort((a, b) => (Number(b.semana) || 0) - (Number(a.semana) || 0))[0];
  if (!ultimo) throw new Error('nenhuma semana fechada nesta obra');
  return { obraId, semana: ultimo.semana };
}

/**
 * Gerador de documento da área (lista única de simulados e de exemplo, em js/app.js).
 * gerar({ obraId, semana? }) devolve { blob, nome, exemplo, simulado } do relatório de uma semana JÁ fechada
 * (padrão: a última). Gerar de novo não gasta: o que custa é fechar a semana ("Atualizar planilha").
 */
export const documentos = [
  {
    id: 'relatorio-da-semana',
    titulo: 'Relatório da semana (PDF)',
    formato: 'pdf',
    simulado: false,
    exemplo: 'obra',
    gerar: async (o) => {
      const { obraId, semana } = await semanaDoDocumento(o);
      return relatorioDaSemana(obraId, semana);
    },
  },
];
