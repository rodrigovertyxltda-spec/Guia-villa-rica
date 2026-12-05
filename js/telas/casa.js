// Casa: memória da casa (projetos finais, fotos de canos e fios, notas e garantias) e nova obra na mesma casa.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^casa-([a-z0-9]+)$/,
    titulo: 'Memória da casa',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Memória da casa', icone: 'casa', ordem: 70, rota: (obra) => (obra.casa ? `casa-${obra.casa}` : null) },
    render: () => emConstrucao('Memória da casa'),
  },
];
