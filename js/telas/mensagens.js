// Mensagens: o que o app enviaria e receberia pelo WhatsApp automático (simulação).
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-mensagens$/,
    titulo: 'Mensagens',
    simulado: true,
    exemplo: false,
    menu: { rotulo: 'Mensagens', icone: 'mensagem', ordem: 60 },
    render: () => emConstrucao('Mensagens'),
  },
];
