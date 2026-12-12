// A Loja do app, o que as telas dos dois lados usam juntas: rotas, preço em Tijolos com o real ao lado, selos da
// demonstração, a linha do tempo do pedido e o formulário de ajuste de quantidade.
// Texto que vem de dado (nome da loja, do produto, endereço, garantia, problema) entra como texto, nunca como HTML.

import * as servico from '../../servicos/loja.js';
import * as regras from '../../nucleo/loja.js';
import { html, etiqueta, selo, nota, lista, dataHora, campo, botao, numero } from '../../ui.js';

export const ROTAS = Object.freeze({
  loja: 'loja',
  carrinho: 'loja-carrinho',
  pedidos: 'loja-pedidos',
  souLoja: 'sou-loja',
  cadastro: 'sou-loja-cadastro',
  estoque: 'sou-loja-estoque',
  importar: 'sou-loja-importar',
  recebidos: 'sou-loja-pedidos',
  repasses: 'sou-loja-repasses',
});

export const rotaDaLoja = (id) => `loja-ver-${id}`;
export const rotaDoProduto = (loja, item) => `loja-produto-${loja}-${item}`;
export const rotaDoPedido = (id) => `loja-pedido-${id}`;
export const rotaDoRecebido = (id) => `sou-loja-pedido-${id}`;
export const rotaDaLista = (obraId, fonte) => `loja-lista-${obraId}-${fonte}`;

/** As fontes de "Comprar esta lista". */
export const FONTES = Object.freeze({ orcamento: 'Orçamento da obra', lista: 'Lista de material', mes: 'Material do mês', compras: 'Pedidos de material em aberto' });

/** O valor do Tijolo do app (o mesmo do app) e a configuração da loja, juntos. */
export async function base() {
  const [config, valor] = await Promise.all([servico.configuracao(), servico.valorDoTijolo()]);
  return { config, valor };
}

/** O preço como a tela mostra: "389 Tijolos (R$ 38,90)". */
export function preco(centavos, valor) {
  return html`<span class="loja-preco" data-preco="${Math.round(centavos)}">${regras.textoDoPreco(centavos, valor)}</span>`;
}

/**
 * O valor em duas partes que não se partem por dentro: "17.320 Tijolos" e "(R$ 1.732,00)". Na tela estreita o real
 * desce inteiro para a linha de baixo, em vez de quebrar no meio ("(R$" numa linha e "1.732,00)" na outra).
 */
export function valorInteiro(centavos, valor) {
  const texto = regras.textoDoPreco(centavos, valor);
  const i = texto.indexOf(' (');
  if (i < 0) return html`<span class="loja-valor"><span>${texto}</span></span>`;
  return html`<span class="loja-valor"><span>${texto.slice(0, i)}</span> <span>${texto.slice(i + 1)}</span></span>`;
}

/** Tijolos do app inteiros com o real ao lado: "300 Tijolos (R$ 30,00)". */
export function tijolos(n, valor) {
  return regras.textoDoPreco(n * valor, valor);
}

/** O recado fixo da demonstração (sem "Entendi": aparece sempre). */
export function recadoDaDemonstracao(config) {
  return html`<div data-demonstracao>${nota({ tipo: 'alerta', titulo: 'Demonstração.', texto: (config.textos && config.textos.demonstracao) || 'Nenhum dinheiro passa pelo app.' })}</div>`;
}

export function seloDaDemonstracao() {
  return selo('exemplo', 'demonstração');
}

export function seloDeExemplo() {
  return selo('exemplo', 'exemplo');
}

/** A etiqueta discreta da loja piloto (a primeira loja de verdade, em teste), ao lado do selo de exemplo. */
export function seloDePiloto(loja) {
  return loja && loja.piloto ? html`<span data-loja-piloto-selo>${etiqueta('Loja piloto')}</span>` : '';
}

const TONS = Object.freeze({ novo: 'alerta', ajustado: 'alerta', recebido: 'ok', entregue: 'ok', recusado: 'perigo', cancelado: 'perigo' });

/** A etiqueta da situação do pedido. */
export function etiquetaDaSituacao(pedido) {
  return html`<span data-situacao="${pedido.situacao}">${etiqueta(regras.NOMES_DAS_SITUACOES[pedido.situacao] || pedido.situacao, TONS[pedido.situacao] || 'neutro')}</span>`;
}

/** A linha do tempo do pedido. */
export function linhaDoTempo(pedido) {
  return html`<ol class="loja-linha-do-tempo" data-linha-do-tempo>${(pedido.linha || []).map((l) => html`<li><strong>${l.texto}</strong> <span class="mudo pequeno">${dataHora(l.em)}</span></li>`)}</ol>`;
}

/** Os itens do pedido, com a quantidade pedida quando a loja mudou. */
export function itensDoPedido(pedido, valor) {
  return lista(pedido.itens.map((l, i) => ({
    titulo: l.nome,
    sub: `${numero(l.quantidade)} ${l.unidade}${l.quantidadePedida !== undefined && l.quantidadePedida !== l.quantidade ? ` (pediu ${numero(l.quantidadePedida)})` : ''}${l.garantia ? ` · ${l.garantia}` : ''}`,
    lado: regras.textoDoPreco(regras.totalDaLinha(l.preco, l.quantidade), valor),
    dados: { 'linha-do-pedido': String(i) },
  })));
}

/** Os números do pedido: itens, frete, total, como pagou e o que voltou. */
export function contasDoPedido(pedido, valor) {
  const c = regras.contasDoPedido(pedido.itens, { frete: pedido.frete }, pedido.entrega && pedido.entrega.tipo);
  const p = pedido.pagamento || { tijolos: 0, pix: 0 };
  const voltou = (pedido.estornos || []).reduce((t, e) => ({ tijolos: t.tijolos + (e.tijolos || 0), pix: t.pix + (e.pix || 0) }), { tijolos: 0, pix: 0 });
  return html`<div class="pilha-p loja-contas" data-contas-do-pedido>
    <p class="lado entre"><span class="mudo">Itens</span><span>${valorInteiro(c.itens, valor)}</span></p>
    <p class="lado entre"><span class="mudo">Frete</span><span>${c.frete ? valorInteiro(c.frete, valor) : 'sem frete'}</span></p>
    <p class="lado entre"><strong>Total</strong><strong data-total-do-pedido="${c.total}">${valorInteiro(c.total, valor)}</strong></p>
    <p class="mudo pequeno" data-pagamento="${p.tijolos}-${p.pix}">Pago com ${p.tijolos ? `${tijolos(p.tijolos, valor)} do saldo` : 'nada do saldo'}${p.pix ? ` e ${regras.textoDoPreco(p.pix, valor).replace(/^.*\((.*)\)$/, '$1')} no Pix` : ''}.</p>
    ${voltou.tijolos || voltou.pix ? html`<p class="mudo pequeno" data-devolvido="${voltou.tijolos}-${voltou.pix}">Voltou: ${voltou.tijolos ? `${regras.textoDeTijolos(voltou.tijolos)} para o saldo` : ''}${voltou.tijolos && voltou.pix ? ' e ' : ''}${voltou.pix ? `${regras.textoDoPreco(voltou.pix, valor).replace(/^.*\((.*)\)$/, '$1')} no Pix` : ''}.</p>` : ''}
  </div>`;
}

/** O formulário da loja para mudar a quantidade (faltou produto). */
export function formularioDoAjuste(pedido) {
  return html`<details class="recolhe" data-ajuste>
    <summary>${regras.NOMES_DAS_ACOES.ajustar}</summary>
    <form class="pilha recolhe-corpo" data-acao="ajustar" novalidate>
      <p class="mudo pequeno">Diga quanto a loja tem de cada produto. O cliente aceita a quantidade nova ou cancela.</p>
      ${pedido.itens.map((l, i) => campo({ nome: `q${i}`, rotulo: `${l.nome} (${l.unidade}, pediu ${numero(l.quantidadePedida ?? l.quantidade)})`, tipo: 'number', modo: 'decimal', valor: String(l.quantidade) }))}
      ${botao({ rotulo: 'Mandar a quantidade nova', envia: true, tipo: 'secundario', largo: true })}
    </form>
  </details>`;
}

/** As quantidades lidas do formulário do ajuste. */
export function quantidadesDoAjuste(pedido, valores) {
  return pedido.itens.map((_, i) => Number(String(valores[`q${i}`] ?? '').replace(',', '.')));
}

/** O texto de cada motivo de recusa das regras, para o aviso. */
export const TEXTO_DO_MOTIVO = Object.freeze({
  situacao: 'O pedido já mudou. Veja de novo.',
  quantidade: 'A quantidade vai de zero até a que o cliente pediu.',
  'ajuste-igual': 'Mude pelo menos uma quantidade.',
  'ajuste-vazio': 'Sem nenhum produto, recuse o pedido.',
  texto: 'Escreva o que aconteceu.',
  saldo: 'O saldo que paga loja não dá. Use menos Tijolos e o resto no Pix.',
  quantidadeTijolos: 'Escreva quantos Tijolos usar (número inteiro).',
  endereco: 'Escreva o endereço da entrega.',
  vazio: 'O carrinho está vazio.',
  minimo: 'Uma das lojas tem pedido mínimo.',
  'sem-entrega': 'Uma das lojas não entrega: escolha retirar na loja.',
  'carrinho-mudou': 'O carrinho mudou. Confira e toque de novo.',
  chave: 'Abra o carrinho de novo.',
  pedido: 'Pedido não encontrado.',
});

// ───────────────────────── a marca da loja (logo, capa, fotos) ─────────────────────────
// A loja piloto (a Constrular, que autorizou a logo e as fotos): quando a loja tem logo e capa, a página dela abre com a fachada, a logo e as
// cores da marca (css/loja.css, [data-marca]).

/** A logo pequena da loja (ou nada). */
export function logoDaLoja(loja, classe = 'loja-logo-mini') {
  return loja && loja.logo ? html`<img class="${classe}" src="${loja.logo}" alt="Logo da ${loja.nome}">` : '';
}

/** O alto da página da loja: a capa (foto da fachada), a logo, o nome, a cidade e a rede social. */
export function vitrineDaLoja(loja) {
  if (!loja || !(loja.capa || loja.logo)) return '';
  return html`<section class="loja-vitrine" data-marca="${loja.id}" data-vitrine>
    ${loja.capa ? html`<img class="loja-capa" src="${loja.capa}" alt="A fachada da ${loja.nome}">` : ''}
    <div class="loja-vitrine-faixa">
      ${logoDaLoja(loja, 'loja-logo')}
      <div class="loja-vitrine-texto">
        <h2>${loja.nome}</h2>
        <p>${loja.cidade}${loja.uf ? ` - ${loja.uf}` : ''}</p>
        ${loja.instagram ? html`<p class="loja-rede">Instagram: ${loja.instagram}</p>` : ''}
      </div>
    </div>
  </section>`;
}

/** As outras fotos da loja ("Conheça a loja"). */
export function fotosDaLoja(loja) {
  const fotos = (loja && loja.fotos) || [];
  if (!fotos.length) return '';
  return html`<div class="loja-fotos" data-fotos-da-loja>${fotos.map((f) => html`<figure class="loja-foto"><img src="${f.src}" alt="${f.texto || ''}" loading="lazy"><figcaption class="mudo pequeno">${f.texto || ''}</figcaption></figure>`)}</div>`;
}
