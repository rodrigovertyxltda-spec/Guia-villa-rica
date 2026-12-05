// Projetos: pranchas da obra (do pacote de conteúdo e das revisões), abertas na tela com zoom.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-projetos$/,
    titulo: 'Projetos',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Projetos', icone: 'documento', ordem: 34 },
    render: () => emConstrucao('Projetos'),
  },
];
