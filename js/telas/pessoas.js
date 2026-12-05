// Pessoas: quem participa da obra, permissões e convites.
// ESQUELETO: esta área ainda não foi construída. A etapa dela troca este arquivo inteiro,
// mantendo o formato de "rotas" descrito no README ("Como criar uma tela").

import { emConstrucao } from '../ui.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-pessoas$/,
    titulo: 'Pessoas e convites',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Pessoas e convites', icone: 'equipe', ordem: 30 },
    render: () => emConstrucao('Pessoas e convites'),
  },
  // Link de convite: só um identificador aleatório e o papel. Abre sem conta (publica: true).
  {
    padrao: /^convite-([a-z0-9]+)-([a-z]+)$/,
    titulo: 'Convite',
    simulado: true,
    exemplo: false,
    publica: true,
    render: () => emConstrucao('Convite'),
  },
];
