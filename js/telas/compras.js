// Compras: pedido de material, cotação, respostas das lojas, "Comprei", nota e chegada.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-compras$/, titulo: 'Compras', simulado: false, exemplo: false, render: () => emConstrucao('Compras') },
];
