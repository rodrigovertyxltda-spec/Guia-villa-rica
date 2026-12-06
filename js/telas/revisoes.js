// Revisões de projeto (seção 5.3) e estimado × confirmado.
// - obra-<id>-revisoes: estimado × confirmado, o que espera decisão, as revisões do profissional e o histórico
//   por disciplina (R00, ajustes à mão e R01, R02… com a situação);
// - obra-<id>-revisao-<id>: uma revisão (R00, ajuste, rascunho para montar e publicar, publicada para aprovar ou
//   recusar, ou só leitura);
// - obra-<id>-revisao-<id>-itens: escolha dos itens da disciplina para o rascunho;
// - obra-<id>-revisao-<id>-arquivo: o projeto em imagem, com zoom.
// As telas ficam em js/telas/revisoes/; as contas em js/nucleo/revisoes.js e js/nucleo/orcamento.js.
// Para o Resumo da obra: cartaoEstimadoConfirmado e estimadoConfirmado (exportados aqui).

import { renderRevisoes } from './revisoes/lista.js';
import { renderRevisao } from './revisoes/revisao.js';
import { renderItensDaRevisao } from './revisoes/itens.js';
import { renderArquivo } from './revisoes/arquivo.js';

export { cartaoEstimadoConfirmado, estimadoConfirmado } from './revisoes/comum.js';

// exemplo: 'obra' → a marca "preço de exemplo" depende da obra aberta: o impacto em reais e o estimado × confirmado
// vêm da tabela de exemplo; a obra do pacote sem tabela não leva a marca.
export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-revisoes$/,
    titulo: 'Revisões de projeto',
    simulado: false,
    exemplo: 'obra',
    menu: { rotulo: 'Revisões de projeto', sub: 'R00, ajustes e revisões por disciplina', icone: 'carimbo', ordem: 20, se: (ctx) => ctx.papel !== 'contador' },
    render: renderRevisoes,
  },
  { padrao: /^obra-([a-z0-9]+)-revisao-([a-z0-9]+)$/, titulo: 'Revisão de projeto', simulado: false, exemplo: 'obra', render: renderRevisao },
  { padrao: /^obra-([a-z0-9]+)-revisao-([a-z0-9]+)-itens$/, titulo: 'Itens da revisão', simulado: false, exemplo: false, render: renderItensDaRevisao },
  { padrao: /^obra-([a-z0-9]+)-revisao-([a-z0-9]+)-arquivo$/, titulo: 'Projeto da revisão', simulado: false, exemplo: false, render: renderArquivo },
];
