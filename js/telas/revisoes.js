// Revisões de projeto: R00, ajuste à mão, revisão de profissional, aprovar e recusar.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-revisoes$/,
    titulo: 'Revisões de projeto',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Revisões de projeto', icone: 'lapis', ordem: 20 },
    render: () => emConstrucao('Revisões de projeto'),
  },
];
