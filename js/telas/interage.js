// Área 'interage': os contatos salvos (lojas e profissionais) e os orçamentos pedidos, com as etapas até o "Recebi" ou
// o "Concluído" (pedido do dono, 19/12/2026: "adicionar ele ou a loja, sempre no Interage"). Da pessoa, com ou sem
// obra, e sem chave da instalação: quem pediu um orçamento sempre acha o pedido. A entrada fica na lista de conversas
// do espaço Interage (js/telas/comunidade/conversas.js), nas telas das lojas e dos profissionais e na barra de baixo.
//
// Rotas:
//   interage                 "Orçamentos pedidos" e "Meus contatos"
//   interage-pedido-<id>     o pedido: resposta, linha do tempo e o que fazer agora

import { renderInterage, renderPedido } from './mercado/interage.js';

export const rotas = [
  { padrao: /^interage$/, titulo: 'Orçamentos e contatos', simulado: false, exemplo: false, render: (ctx) => renderInterage(ctx) },
  { padrao: /^interage-pedido-([a-z0-9]+)$/, titulo: 'Pedido de orçamento', simulado: false, exemplo: false, render: (ctx, id) => renderPedido(ctx, id) },
];
