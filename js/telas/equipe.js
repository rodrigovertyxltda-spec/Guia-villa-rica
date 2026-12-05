// Equipe: pessoas, combinados, presença, vales, folha, remessa e comprovante.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-equipe$/, titulo: 'Equipe', simulado: false, exemplo: false, render: () => emConstrucao('Equipe') },
];
