// Área 'loja': a Loja do app (material de obra e eletrodoméstico, pago com Tijolos comprados e/ou Pix).
// Fora do MVP: todas as rotas levam parte 'loja' e só abrem com a chave 'loja' da instalação ligada, ou com o link
// de teste (#teste-loja) neste aparelho; o arquivo publicado liga a chave para todos (pedido do dono, 12/12/2026), com
// "Sou lojista" na Loja levando ao painel do lojista (#painel-loja). Sem servidor nesta versão: tudo é DEMONSTRAÇÃO (selo no topo), as lojas de
// exemplo são marcadas e nenhum dinheiro de verdade passa por aqui. O contrato do servidor está em docs/loja-servidor.md.
//
// Rotas do cliente:
//   loja                          Comprar material: busca, lojas da cidade e carrinho
//   loja-ver-<loja>               os produtos de uma loja (a loja piloto: capa, logo, fotos e seções)
//   loja-produto-<loja>-<item>    um produto da loja, com a quantidade e "Pôr no carrinho"
//   loja-lista-<obra>-<fonte>     "Comprar esta lista" (orcamento, lista, mes, compras)
//   loja-carrinho                 carrinho e "Fechar" (entrega ou retirada, saldo de Tijolos e/ou Pix)
//   loja-pedidos                  Meus pedidos na loja
//   loja-pedido-<pedido>          acompanhar o pedido, "Recebi", problema
// Rotas da loja ("Sou loja"):
//   painel-loja                   o painel do lojista (link só da loja piloto: liga o teste e o modo painel, js/app.js)
//   sou-loja, sou-loja-cadastro, sou-loja-estoque, sou-loja-importar, sou-loja-pedidos, sou-loja-pedido-<pedido>,
//   sou-loja-repasses

import { buscarPelaBarra, renderLoja, renderVerLoja, renderProduto, renderLista, renderCarrinho, renderPedidos, renderPedido } from './loja/cliente.js';
import { renderSouLoja, renderCadastro, renderEstoque, renderImportar, renderRecebidos, renderRecebido, renderRepasses } from './loja/lojista.js';
import { renderPainel } from './loja/painel.js';
import { painelLigado } from '../servicos/loja.js';

export { buscarPelaBarra };

const SELO = 'demonstração';
// No modo painel do lojista (#painel-loja), as telas da loja ficam sem o cabeçalho do app de obra: cada uma traz o
// alto do painel (js/telas/loja/painel.js), com a loja, as etiquetas, a navegação e "Sair do painel".
const r = (padrao, titulo, render) => ({ padrao, parte: 'loja', titulo, simulado: false, exemplo: SELO, semCabecalho: () => painelLigado(), render });

export const rotas = [
  r(/^loja$/, 'Comprar material', (ctx) => renderLoja(ctx)),
  r(/^loja-ver-([a-z0-9]+)$/, 'Loja', (ctx, id) => renderVerLoja(ctx, id)),
  r(/^loja-produto-([a-z0-9]+)-([a-z0-9]+)$/, 'Produto', (ctx, loja, item) => renderProduto(ctx, loja, item)),
  r(/^loja-lista-([a-z0-9]+)-orcamento$/, 'Comprar esta lista', (ctx, obra) => renderLista(ctx, obra, 'orcamento')),
  r(/^loja-lista-([a-z0-9]+)-lista$/, 'Comprar esta lista', (ctx, obra) => renderLista(ctx, obra, 'lista')),
  r(/^loja-lista-([a-z0-9]+)-mes$/, 'Comprar esta lista', (ctx, obra) => renderLista(ctx, obra, 'mes')),
  r(/^loja-lista-([a-z0-9]+)-compras$/, 'Comprar esta lista', (ctx, obra) => renderLista(ctx, obra, 'compras')),
  r(/^loja-carrinho$/, 'Carrinho', (ctx) => renderCarrinho(ctx)),
  r(/^loja-pedidos$/, 'Meus pedidos na loja', (ctx) => renderPedidos(ctx)),
  r(/^loja-pedido-([a-z0-9]+)$/, 'Pedido na loja', (ctx, id) => renderPedido(ctx, id)),
  r(/^painel-loja$/, 'Painel da loja', (ctx) => renderPainel(ctx)),
  r(/^sou-loja$/, 'Sou loja', (ctx) => renderSouLoja(ctx)),
  r(/^sou-loja-cadastro$/, 'Cadastro da loja', (ctx) => renderCadastro(ctx)),
  r(/^sou-loja-estoque$/, 'Estoque', (ctx) => renderEstoque(ctx)),
  r(/^sou-loja-importar$/, 'Colar a lista do estoque', (ctx) => renderImportar(ctx)),
  r(/^sou-loja-pedidos$/, 'Pedidos recebidos', (ctx) => renderRecebidos(ctx)),
  r(/^sou-loja-pedido-([a-z0-9]+)$/, 'Pedido recebido', (ctx, id) => renderRecebido(ctx, id)),
  r(/^sou-loja-repasses$/, 'Repasses', (ctx) => renderRepasses(ctx)),
];
