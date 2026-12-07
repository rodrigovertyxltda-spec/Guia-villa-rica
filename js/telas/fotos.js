// Área "fotos e medição" (seção 5.7): a aba "Fotos" da obra, "Fotos da obra" (a sequência guiada pela câmera),
// a galeria por local e etapa ou por data, a foto aberta com zoom, as medições para confirmar e as fotos de
// canos e fios da casa (memória da casa), e "Medir pela foto" (pedido do dono, 06/12/2026: rotas 'medir' e
// 'medir-<id>', fora da obra, em js/telas/fotos/medir.js; as contas em js/nucleo/medir-foto.js).
// Telas em js/telas/fotos/; regras em js/nucleo/cronograma.js e js/nucleo/medicoes.js.

import { renderInicio } from './fotos/inicio.js';
import { renderFotografar, renderEscolherEmbutidos } from './fotos/sequencia.js';
import { renderGaleria, renderFoto } from './fotos/galeria.js';
import { renderMedicoes } from './fotos/medicoes.js';
import { renderEmbutidos } from './fotos/embutidos.js';
import { veFotos } from './fotos/comum.js';
import { rotas as rotasDeMedir } from './fotos/medir.js';

/**
 * Fotos de canos e fios (tipo 'embutidos') de todas as obras de uma casa, por local. É o que a memória da casa usa.
 * Veja js/telas/fotos/embutidos.js.
 */
export { fotosDeEmbutidosDaCasa } from './fotos/embutidos.js';

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-fotos$/, titulo: 'Fotos', simulado: false, exemplo: false, render: renderInicio },
  // A sugestão de avanço depois da foto é a simulação da leitura de foto por IA (seção 6.2): a tela leva o selo.
  { padrao: /^obra-([a-z0-9]+)-fotografar$/, titulo: 'Fotos da obra', simulado: true, exemplo: false, render: renderFotografar },
  { padrao: /^obra-([a-z0-9]+)-fotografar-embutidos$/, titulo: 'Fotografar canos e fios', simulado: false, exemplo: false, render: renderEscolherEmbutidos },
  { padrao: /^obra-([a-z0-9]+)-galeria$/, titulo: 'Todas as fotos', simulado: false, exemplo: false, render: renderGaleria },
  { padrao: /^obra-([a-z0-9]+)-foto-([a-z0-9]+)$/, titulo: 'Foto', simulado: false, exemplo: false, render: renderFoto },
  {
    padrao: /^obra-([a-z0-9]+)-medicoes$/,
    titulo: 'Medições para confirmar',
    simulado: false,
    exemplo: false,
    render: renderMedicoes,
    menu: { rotulo: 'Medições para confirmar', sub: 'O percentual das fotos que entra na folha', icone: 'esquadro', ordem: 11, se: (ctx) => ctx.pode('confirmarMedicao') },
  },
  {
    padrao: /^obra-([a-z0-9]+)-embutidos$/,
    titulo: 'Canos e fios',
    simulado: false,
    exemplo: false,
    render: renderEmbutidos,
    menu: { rotulo: 'Canos e fios', sub: 'Fotos da elétrica e da hidráulica embutidas', icone: 'tomada', ordem: 12, se: veFotos },
  },
  // Medir pela foto: 'medir' e 'medir-<id>' (uma foto da obra, pelo id em `fotos`, ou uma medição guardada em
  // `medidasDaFoto`). Abre sem obra; guardar segue a porta de 'mandarFoto' na hora do toque.
  ...rotasDeMedir,
];
