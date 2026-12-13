// Compras: pedido de material, cotação, respostas das lojas (propostas), "Comprei", nota, chegada,
// lista de compras e lojas da obra. As telas ficam em js/telas/compras/; este arquivo junta as rotas,
// para todas acenderem a aba "Compras" da obra.

import { rotas as rotasDePedidos } from './compras/pedidos.js';
import { rotas as rotasDeCotacao } from './compras/cotacao.js';
import { rotas as rotasDeCompra } from './compras/compra.js';
import { rotas as rotasDeLojas } from './compras/lojas.js';
import { rotas as rotasDaCotacaoAnexada } from './compras/anexada.js';
import { devolverCotacoesSemResposta } from './compras/envio.js';
import * as sessao from '../sessao.js';

export const rotas = [...rotasDePedidos, ...rotasDeCotacao, ...rotasDeCompra, ...rotasDeLojas, ...rotasDaCotacaoAnexada];

/**
 * Ao abrir o app (js/app.js): devolve os Tijolos do app das cotações pelo app que ficaram 24 horas sem proposta,
 * em todas as obras da conta, sem esperar alguém abrir as telas de compras. As telas continuam conferindo também.
 */
export async function aoAbrir() {
  if (sessao.emVerComo()) return;
  const { minhas, trabalho } = await sessao.obrasDaConta();
  for (const obra of [...minhas, ...trabalho.map((t) => t.obra)]) {
    if (!obra || obra.removido) continue;
    await devolverCotacoesSemResposta(obra.id);
  }
}
