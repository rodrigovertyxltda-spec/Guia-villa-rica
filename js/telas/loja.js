// Área 'loja': as LOJAS PERTO DE VOCÊ (pedido do dono, 19/12/2026: "igual iFood") e o "Sou loja".
// Só abre com a chave 'loja' da instalação ligada (ou o link de teste #teste-loja neste aparelho).
//
// O CAMINHO DO CLIENTE MUDOU (19/12/2026): itens SEM PREÇO, carrinho por loja e "Pedir orçamento no WhatsApp" (a
// mensagem pronta vai para o WhatsApp da loja e o pedido fica no Interage, js/telas/interage.js). A loja responde com o
// orçamento; o pagamento é combinado DIRETO com a loja, fora do app (regra do dono: pagamento desligado até o app rodar
// 100%). As telas novas estão em js/telas/mercado/ e as regras em js/nucleo/mercado.js.
//
// O fechamento antigo com Tijolos do app e/ou Pix (demonstração: js/telas/loja/cliente.js renderCarrinho, renderProduto,
// renderLista; js/servicos/loja.js fechar) FICOU NO CÓDIGO, MAS NÃO É ALCANÇÁVEL pelo cliente: 'loja', 'loja-ver-',
// 'loja-produto-', 'loja-carrinho' e 'loja-lista-' agora abrem as telas novas. Só o painel da loja piloto (#painel-loja,
// modo painel ligado) continua com as telas antigas do lojista; os pedidos antigos ('loja-pedidos', 'loja-pedido-')
// ainda abrem para quem tem pedido de demonstração guardado.
//
// Rotas do cliente:
//   loja                          Lojas perto de você: lugar, filtros por categoria, ordem, cartões das lojas
//   loja-ver-<loja>               a loja: horário, entrega, itens sem preço e o "Pôr"
//   loja-produto-<loja>-<item>    (antigo) abre a página da loja
//   loja-carrinho                 os carrinhos (um por loja)
//   loja-carrinho-<loja>          o carrinho da loja e o "Pedir orçamento no WhatsApp"
//   loja-lista-<obra>-<fonte>     "Comprar esta lista": escolher a loja e encher o carrinho dela (sem preço)
// Rotas da loja ("Sou loja"):
//   sou-loja                      a loja, os pedidos de orçamento que chegaram e os itens
//   sou-loja-cadastro             cadastro: categorias, cidade, bairro, localização, WhatsApp, horário, entrega, prazo, taxa
//   sou-loja-estoque              os itens (sem preço), com os itens comuns de obra
//   sou-loja-orcamento-<pedido>   responder o pedido (preço por item, taxa, prazo, formas, validade) e as etapas da loja
//   painel-loja, sou-loja-importar, sou-loja-pedidos, sou-loja-pedido-<pedido>, sou-loja-repasses: o painel antigo da
//   loja piloto (demonstração com Tijolos), sem entrada pelo caminho novo.

import { buscarPelaBarra as buscarPelaBarraAntiga, renderVerLoja, renderProduto, renderPedidos, renderPedido } from './loja/cliente.js';
import { renderSouLoja, renderCadastro, renderEstoque, renderImportar, renderRecebidos, renderRecebido, renderRepasses } from './loja/lojista.js';
import { renderPainel } from './loja/painel.js';
import { painelLigado } from '../servicos/loja.js';
import * as mercado from './mercado/lojas.js';
import * as minhaLoja from './mercado/minha-loja.js';

/** A frase da barra de baixo ("comprar cimento"): a lista de lojas abre procurando (e a loja antiga também). */
export function buscarPelaBarra(frase) {
  mercado.buscarPelaBarra(frase);
  buscarPelaBarraAntiga(frase);
}

const SELO = 'demonstração';
// No modo painel do lojista (#painel-loja), as telas da loja ficam sem o cabeçalho do app de obra: cada uma traz o
// alto do painel (js/telas/loja/painel.js), com a loja, as etiquetas, a navegação e "Sair do painel".
const r = (padrao, titulo, render) => ({ padrao, parte: 'loja', titulo, simulado: false, exemplo: SELO, semCabecalho: () => painelLigado(), render });
// As telas novas: sem o selo "demonstração" no topo (cada loja de exemplo tem o selo dela). No modo painel da loja
// piloto, as que o painel usa continuam abrindo a tela antiga.
const n = (padrao, titulo, render) => ({ padrao, parte: 'loja', titulo, simulado: false, exemplo: false, semCabecalho: () => painelLigado(), render });
const noPainel = (antiga, nova) => (...a) => (painelLigado() ? antiga(...a) : nova(...a));

export const rotas = [
  n(/^loja$/, 'Lojas perto de você', (ctx) => mercado.renderLojas(ctx)),
  n(/^loja-ver-([a-z0-9]+)$/, 'Loja', noPainel((ctx, id) => renderVerLoja(ctx, id), (ctx, id) => mercado.renderVerLoja(ctx, id))),
  n(/^loja-produto-([a-z0-9]+)-([a-z0-9]+)$/, 'Loja', noPainel((ctx, loja, item) => renderProduto(ctx, loja, item), (ctx, loja) => mercado.renderVerLoja(ctx, loja))),
  n(/^loja-lista-([a-z0-9]+)-orcamento$/, 'Pedir esta lista', (ctx, obra) => mercado.renderLista(ctx, obra, 'orcamento')),
  n(/^loja-lista-([a-z0-9]+)-lista$/, 'Pedir esta lista', (ctx, obra) => mercado.renderLista(ctx, obra, 'lista')),
  n(/^loja-lista-([a-z0-9]+)-mes$/, 'Pedir esta lista', (ctx, obra) => mercado.renderLista(ctx, obra, 'mes')),
  n(/^loja-lista-([a-z0-9]+)-compras$/, 'Pedir esta lista', (ctx, obra) => mercado.renderLista(ctx, obra, 'compras')),
  n(/^loja-carrinho$/, 'Carrinhos', (ctx) => mercado.renderCarrinhos(ctx)),
  n(/^loja-carrinho-([a-z0-9]+)$/, 'Carrinho', (ctx, id) => mercado.renderCarrinho(ctx, id)),
  r(/^loja-pedidos$/, 'Meus pedidos na loja', (ctx) => renderPedidos(ctx)),
  r(/^loja-pedido-([a-z0-9]+)$/, 'Pedido na loja', (ctx, id) => renderPedido(ctx, id)),
  r(/^painel-loja$/, 'Painel da loja', (ctx) => renderPainel(ctx)),
  n(/^sou-loja$/, 'Sou loja', noPainel((ctx) => renderSouLoja(ctx), (ctx) => minhaLoja.renderSouLoja(ctx))),
  n(/^sou-loja-cadastro$/, 'Cadastro da loja', noPainel((ctx) => renderCadastro(ctx), (ctx) => minhaLoja.renderCadastro(ctx))),
  n(/^sou-loja-estoque$/, 'Itens da loja', noPainel((ctx) => renderEstoque(ctx), (ctx) => minhaLoja.renderItens(ctx))),
  n(/^sou-loja-orcamento-([a-z0-9]+)$/, 'Pedido de orçamento', (ctx, id) => minhaLoja.renderResposta(ctx, id)),
  r(/^sou-loja-importar$/, 'Colar a lista do estoque', (ctx) => renderImportar(ctx)),
  r(/^sou-loja-pedidos$/, 'Pedidos recebidos', (ctx) => renderRecebidos(ctx)),
  r(/^sou-loja-pedido-([a-z0-9]+)$/, 'Pedido recebido', (ctx, id) => renderRecebido(ctx, id)),
  r(/^sou-loja-repasses$/, 'Repasses', (ctx) => renderRepasses(ctx)),
];
