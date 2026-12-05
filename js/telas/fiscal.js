// Fiscal: notas, pendências e o material do mês para o contador.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-fiscal$/,
    titulo: 'Notas e contador',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Notas e contador', icone: 'documento', ordem: 40 },
    render: () => emConstrucao('Notas e contador'),
  },
];
