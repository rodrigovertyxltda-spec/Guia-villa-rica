// Consultar a obra: busca por palavras nos fatos, guias e pranchas do pacote de conteúdo.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-consulta$/,
    titulo: 'Consultar a obra',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Consultar a obra', icone: 'info', ordem: 38 },
    render: () => emConstrucao('Consultar a obra'),
  },
];
