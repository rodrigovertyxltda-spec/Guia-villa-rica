// Projetos: pranchas da obra (do pacote de conteúdo e das revisões), abertas na tela com zoom.
// As telas ficam em js/telas/conteudo/pranchas.js (lista, projeto aberto e "baixar as pranchas") e o zoom em
// js/telas/conteudo/visor.js.

import { renderProjetos, renderProjeto, renderImagemDaObra } from './conteudo/pranchas.js';
import { rotas as rotasDoLevantamento } from './levantamento.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-projetos$/,
    titulo: 'Projetos',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Projetos', sub: 'Pranchas por disciplina, com zoom', icone: 'prancha', ordem: 34 },
    render: renderProjetos,
  },
  { padrao: /^obra-([a-z0-9]+)-projeto-([a-z0-9]+)$/, titulo: 'Projeto', simulado: false, exemplo: false, render: renderProjeto },
  // Imagem da obra do pacote (3D ou foto do resumo), aberta no mesmo visor das pranchas. O número começa em 1.
  { padrao: /^obra-([a-z0-9]+)-imagem-([a-z0-9]+)$/, titulo: 'Imagem da obra', simulado: false, exemplo: false, render: renderImagemDaObra },
  // Levantamento pela planta anexada (DXF, PDF ou foto): 'levantamento', fora da obra (js/telas/levantamento.js).
  ...rotasDoLevantamento,
];
