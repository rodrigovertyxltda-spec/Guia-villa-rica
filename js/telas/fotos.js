// Fotos: sequência guiada de fotos da obra, medição e avanço do cronograma.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-fotos$/, titulo: 'Fotos', simulado: false, exemplo: false, render: () => emConstrucao('Fotos da obra') },
];
