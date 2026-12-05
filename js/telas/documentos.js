// Documentação da obra: passos, situação, anexo e lembrete.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-documentos$/,
    titulo: 'Documentação',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Documentação', icone: 'lista', ordem: 50 },
    render: () => emConstrucao('Documentação'),
  },
];
