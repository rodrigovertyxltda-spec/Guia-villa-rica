// Documentação da obra (seção 5.2) e lembretes por data (seção 7.1).
// A tela fica em js/telas/documentos/lista.js; os cartões de lembrete, em js/telas/documentos/lembretes.js.
// As rotas do fim da obra ficam em js/telas/vida.js (área "vida" de js/app.js).

import { renderDocumentos } from './documentos/lista.js';

export { cartoesDeLembrete, lembretesDeHoje } from './documentos/lembretes.js';
export { situacoesDaObra } from './documentos/lista.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-documentos$/,
    titulo: 'Documentação',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Documentação', sub: 'Passos de documento, anexos e lembretes', icone: 'documento', ordem: 50 },
    render: (ctx) => renderDocumentos(ctx),
  },
];
