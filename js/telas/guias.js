// Guias: textos de apoio da obra que vêm no pacote de conteúdo.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-guias$/,
    titulo: 'Guias',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Guias', icone: 'lista', ordem: 36 },
    render: () => emConstrucao('Guias'),
  },
];
