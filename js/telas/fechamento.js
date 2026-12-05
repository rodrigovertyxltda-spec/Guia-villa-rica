// Fechamento de sexta: lista do que falta, cópia congelada da planilha e relatório da semana.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-fechamento$/,
    titulo: 'Fechar a semana',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Fechar a semana', icone: 'calendario', ordem: 10 },
    render: () => emConstrucao('Fechar a semana'),
  },
];
