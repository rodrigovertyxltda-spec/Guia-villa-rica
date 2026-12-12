// Rotas da vida da obra (seção 5.10). Registradas por js/telas/vida.js (área "vida" de js/app.js).

import { renderFim, renderArquivo } from './fim.js';
import { renderNovaObraNaCasa } from './nova.js';
import { renderEnxoval } from './enxoval.js';

const ativa = (ctx) => Boolean(ctx && ctx.obra && ctx.obra.situacao !== 'fechada');
const fechada = (ctx) => Boolean(ctx && ctx.obra && ctx.obra.situacao === 'fechada');

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-fim$/,
    titulo: 'Fim da obra',
    simulado: false,
    exemplo: 'obra',
    menu: { rotulo: 'Fim da obra', sub: 'Fechar a obra, planilha final e excluir', icone: 'bandeira', ordem: 90, se: (ctx) => ativa(ctx) && ctx.pode('fecharObra') },
    render: (ctx) => renderFim(ctx),
  },
  {
    padrao: /^obra-([a-z0-9]+)-arquivo$/,
    titulo: 'Arquivo da obra',
    simulado: false,
    exemplo: 'obra',
    menu: { rotulo: 'Arquivo da obra', sub: 'Planilha final, garantias e o que ainda vale no arquivo', icone: 'gaveteiro', ordem: 5, se: (ctx) => fechada(ctx) },
    render: (ctx) => renderArquivo(ctx),
  },
  {
    // O enxoval da casa nova (js/telas/vida/enxoval.js): só o titular, com a obra aberta ou no arquivo. Preço de exemplo.
    padrao: /^obra-([a-z0-9]+)-enxoval$/,
    titulo: 'Enxoval da casa',
    simulado: false,
    exemplo: true,
    render: (ctx) => renderEnxoval(ctx),
  },
  {
    padrao: /^casa-([a-z0-9]+)-nova-obra$/,
    titulo: 'Nova obra nesta casa',
    simulado: false,
    exemplo: false,
    render: (ctx, casaId) => renderNovaObraNaCasa(ctx, casaId),
  },
  {
    // A mesma tela, aberta do arquivo de uma obra: a obra nova herda dela (obra anterior e, sem nota na casa, a nota).
    padrao: /^casa-([a-z0-9]+)-nova-obra-de-([a-z0-9]+)$/,
    titulo: 'Nova obra nesta casa',
    simulado: false,
    exemplo: false,
    render: (ctx, casaId, obraId) => renderNovaObraNaCasa(ctx, casaId, obraId),
  },
];
