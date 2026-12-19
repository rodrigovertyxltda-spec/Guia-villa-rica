// A Loja do app, o lado do cliente: a Loja do app, a loja e o estoque dela, "Comprar esta lista" (orçamento,
// lista de material, material do mês, pedidos em aberto), o carrinho com "Fechar" (Pix e/ou saldo de Tijolos do app
// comprados), "Meus pedidos na loja" e o pedido com a linha do tempo, o "Recebi" e o aviso de problema.
// Tudo em DEMONSTRAÇÃO (js/servicos/loja.js). Ao receber, a compra entra na obra (coleção 'compras').

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import * as servico from '../../servicos/loja.js';
import * as regras from '../../nucleo/loja.js';
import { mesDaTabelaDaObra } from '../../nucleo/orcamento.js';
import { html, botao, vazio, nota, secao, lista, campo, aviso, perguntar, confirmar, numero, acaoPrincipal, cartao, icone, escolherArquivo, reduzirImagem } from '../../ui.js';
import { somarDias, formatarDiaCurto, ehDia } from '../../nucleo/datas.js';
import { obraAtual } from '../inicio/obra-atual.js';
import { emEstimativa, DEPOIS_DE_INICIAR } from '../../nucleo/fase.js';
import { figuraDoMaterial } from '../../figura-do-material.js';
import { marcarPedidoVisto } from '../inicio/lembretes.js';
import {
  ROTAS, FONTES, base, preco, tijolos, recadoDaDemonstracao, seloDeExemplo, seloDePiloto, etiquetaDaSituacao, linhaDoTempo, itensDoPedido,
  contasDoPedido, rotaDaLoja, rotaDoPedido, rotaDaLista, formularioDoAjuste, quantidadesDoAjuste, TEXTO_DO_MOTIVO,
  rotaDoProduto, vitrineDaLoja, fotosDaLoja, logoDaLoja,
} from './comum.js';
import { cabecaDoPainel, lojaDoPainelSeLigado, entradaDoLojista } from './painel.js';

// "Ver minha vitrine" no painel do lojista: a página da loja como o cliente vê, sem "Pôr no carrinho".
let soVer = false;

// A frase da barra ("comprar cimento") vira a busca da loja.
let buscaPendente = '';

/** "1 dia", "3 dias" (revisão 3, achado 21: no lugar de "dia(s)"). */
export function dias(n) {
  const v = Number(n) || 0;
  return `${v} ${v === 1 ? 'dia' : 'dias'}`;
}

/** A ordem da busca: 0 o nome igual, 1 o nome que começa com o buscado, 2 uma palavra que começa com ele, 3 o resto. */
export function relevancia(nome, buscado) {
  const n = regras.normalizarTexto(nome);
  const b = String(buscado || '').trim();
  if (!b) return 3;
  if (n === b) return 0;
  if (n.startsWith(b)) return 1;
  if (n.split(' ').some((p) => p.startsWith(b))) return 2;
  return 3;
}

/** A barra de baixo leva a frase: a loja abre já procurando o produto. */
export function buscarPelaBarra(frase) {
  const t = regras.normalizarTexto(frase)
    .replace(/\b(quero|preciso|vou|de|comprar|compra|um|uma|uns|umas|o|a|os|as|na|no|loja|pelo|pela|app)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  buscaPendente = /\blista\b/.test(t) ? '' : t.slice(0, 60);
}

/**
 * "Chega até 15/12" (rodada 2: a data de entrega que não bate): o dia de hoje (ou o do pedido) mais o prazo da loja.
 * Só um dia do calendário, sem hora: a loja confirma no pedido.
 */
export function chegaAte(prazoDias, desde) {
  const dia = ehDia(desde) ? desde : tempo.diaLocal(desde || undefined);
  const prazo = Number.isFinite(Number(prazoDias)) ? Math.max(0, Math.round(Number(prazoDias))) : 1;
  return formatarDiaCurto(somarDias(dia, prazo));
}

function conta(ctx) {
  return ctx.conta ? ctx.conta.id : null;
}

function semConta() {
  return vazio({ icone: 'sacolaDeCompras', titulo: 'Entre na sua conta para comprar', acoes: botao({ rotulo: 'Entrar', href: '#entrar' }) });
}

function linhaDoSaldo(s, valor) {
  // Revisão de uso (rodada 2, item 11): uma frase só; o porquê da diferença para o saldo do topo fica no "Por quê?".
  return html`<div class="loja-saldo" data-saldo-da-loja="${s.pagaLoja}"><p>Você tem <strong>${tijolos(s.pagaLoja, valor)}</strong> para a loja.</p>${s.naoPaga ? html`<details class="loja-saldo-porque"><summary>Por que é diferente do saldo do topo?${icone('avancar')}</summary><p class="mudo pequeno">Os ${regras.textoDeTijolos(s.naoPaga)} grátis do mês e de brinde são para usar no app. Só os comprados pagam a loja.</p></details>` : ''}</div>`;
}

// O carrinho de agora, para as linhas dos produtos mostrarem "– 1 +" no lugar de "Pôr no carrinho".
let noCarrinho = new Map();

function lembrarCarrinho(contaId) {
  noCarrinho = new Map(contaId ? servico.carrinho(contaId).linhas.map((l) => [`${l.loja}|${l.item}`, l.quantidade]) : []);
}

function botaoPor(lojaId, item) {
  if (item.acabou || !(item.quantidade > 0)) return html`<span class="mudo pequeno" data-acabou>acabou</span>`;
  if (soVer) return '';
  const q = noCarrinho.get(`${lojaId}|${item.id}`);
  // Revisão de uso (rodada 2, item 5): depois do primeiro toque, o botão vira "– quantidade +".
  if (q > 0) {
    return html`<div class="loja-passo" role="group" aria-label="Quantidade de ${item.nome} no carrinho" data-passo-do-carrinho="${item.id}">
      <button type="button" class="loja-passo-botao" data-acao="carrinho-menos" data-loja="${lojaId}" data-item="${item.id}" aria-label="Um a menos">${icone('menos')}</button>
      <output class="loja-passo-valor" data-quantidade-no-carrinho>${numero(q)}</output>
      <button type="button" class="loja-passo-botao" data-acao="carrinho-mais" data-loja="${lojaId}" data-item="${item.id}" aria-label="Um a mais">${icone('mais')}</button>
    </div>`;
  }
  return botao({ rotulo: 'Pôr no carrinho', acao: 'por', tipo: 'secundario', dados: { loja: lojaId, item: item.id } });
}

/**
 * A barra do carrinho, grudada embaixo nas telas da Loja (revisão de uso, rodada 2, item 5): quantos itens, o total e
 * "Ver carrinho". Só aparece com alguma coisa no carrinho.
 */
async function barraDoCarrinho(contaId, valor) {
  if (!contaId || soVer) return '';
  const linhas = servico.carrinho(contaId).linhas;
  if (!linhas.length) return '';
  const montado = await servico.carrinhoMontado(contaId, 'retirada');
  const total = montado.partes.reduce((t, p) => t + p.contas.itens, 0);
  const n = linhas.length;
  return html`<a class="loja-barra-carrinho" href="#${ROTAS.carrinho}" data-barra-do-carrinho="${n}">
    ${icone('sacolaDeCompras')}
    <span class="loja-barra-texto"><strong>Carrinho · ${n} ${n === 1 ? 'item' : 'itens'}</strong><span>${regras.textoDeTijolos(Math.round(regras.precoEmTijolos(total, valor)))}</span></span>
    <span class="loja-barra-ver">Ver carrinho</span>
  </a>`;
}

/** As ações do "– 1 +" das linhas dos produtos. */
function acoesDoPasso(ctx, contaId) {
  const mudar = (el, delta) => {
    const atual = noCarrinho.get(`${el.dataset.loja}|${el.dataset.item}`) || 0;
    servico.quantidadeNoCarrinho(contaId, el.dataset.loja, el.dataset.item, Math.max(0, Math.round((atual + delta) * 100) / 100));
    ctx.atualizar();
  };
  return { 'carrinho-menos': (el) => mudar(el, -1), 'carrinho-mais': (el) => mudar(el, 1) };
}

function linhaDoProduto(loja, item, valor) {
  return html`<li class="loja-produto" data-produto="${item.id}">
    ${figuraDoMaterial(item)}<div class="loja-produto-texto">
      <strong>${item.loja || loja ? html`<a href="#${rotaDoProduto(item.loja || loja.id, item.id)}" data-ver-produto="${item.id}">${item.nome}</a>` : item.nome}</strong>
      <span class="mudo pequeno">${item.unidade} · ${preco(item.preco, valor)}${loja ? html` · ${loja.nome}` : ''}</span>
      ${item.garantia ? html`<span class="mudo pequeno" data-garantia>${item.garantia}</span>` : ''}
      ${item.precoDeExemplo ? html`<span class="loja-preco-exemplo" data-preco-de-exemplo>preço de exemplo</span>` : ''}
    </div>
    ${botaoPor(item.loja || (loja && loja.id), item)}
  </li>`;
}

async function cidadeDaPessoa() {
  const { atual } = await obraAtual().catch(() => ({ atual: null }));
  const obra = atual && atual.obra ? atual.obra : null;
  return { obra, cidade: obra ? obra.cidade : '', uf: obra ? obra.uf : '' };
}

function acaoPor(ctx, contaId, extra = {}) {
  return async (el) => {
    servico.porNoCarrinho(contaId, [{ loja: el.dataset.loja, item: el.dataset.item, quantidade: 1 }], extra);
    aviso('Foi para o carrinho.', { tipo: 'ok', acao: { rotulo: 'Ver carrinho', fn: () => ctx.ir(ROTAS.carrinho) } });
    ctx.atualizar();
  };
}

/** 'loja': a Loja do app. O carrinho tem uma porta só: a barra grudada embaixo (rodada 2), com alguma coisa nele. */
export async function renderLoja(ctx) {
  const contaId = conta(ctx);
  if (!contaId) return semConta();
  const { config, valor } = await base();
  const { obra, cidade, uf } = await cidadeDaPessoa();
  const [todas, s] = await Promise.all([servico.lojas({ cidade, uf }), servico.saldo(contaId)]);
  const busca = buscaPendente;
  buscaPendente = '';
  const achar = (texto) => {
    const t = regras.normalizarTexto(texto);
    if (!t) return [];
    const palavras = t.split(' ').filter((p) => p.length > 1);
    return todas.flatMap((l) => (l.itens || []).filter((i) => palavras.every((p) => regras.normalizarTexto(i.nome).includes(p.length > 4 && p.endsWith('s') ? p.slice(0, -1) : p))).map((i) => ({ loja: l, item: i })))
      // Primeiro o nome igual ao buscado, depois o que começa com ele, depois o resto; no mesmo grupo, o mais barato
      // (revisão 3, achado 21: "cimento" trazia antes "cola de cimento" mais barata).
      .sort((a, b) => relevancia(a.item.nome, t) - relevancia(b.item.nome, t) || a.item.preco - b.item.preco).slice(0, 30);
  };
  soVer = false;
  lembrarCarrinho(contaId);
  const barra = await barraDoCarrinho(contaId, valor);
  const resultadoHtml = (texto) => {
    if (!texto) return '';
    const achados = achar(texto);
    return achados.length
      ? html`<ul class="loja-produtos" data-resultado-da-busca>${achados.map((a) => linhaDoProduto(a.loja, a.item, valor))}</ul>`
      : html`<p class="mudo" data-resultado-da-busca>Nenhuma loja tem "${texto}" agora.</p>`;
  };
  ctx.mostrar(html`<div class="pilha loja" data-loja-cliente>
    ${recadoDaDemonstracao(config)}
    ${linhaDoSaldo(s, valor)}
    <form class="lado" data-acao="buscar" role="search">
      ${campo({ nome: 'busca', rotulo: 'O que você quer comprar?', valor: busca, exemplo: 'cimento, fio, geladeira…' })}
      ${botao({ rotulo: 'Procurar', envia: true, tipo: 'secundario', icone: 'lupa' })}
    </form>
    <div data-parte="resultado">${resultadoHtml(busca)}</div>
    ${obra ? cartao({ icone: 'caderneta', titulo: 'Comprar a lista da obra', sub: obra.nome || 'Obra', rodape: html`<div class="pilha-p">
      ${botao({ rotulo: 'Comprar o orçamento da obra', href: `#${rotaDaLista(obra.id, 'orcamento')}`, tipo: 'secundario', largo: true, dados: { 'comprar-lista': 'orcamento' } })}
      ${botao({ rotulo: 'Comprar os pedidos em aberto', href: `#${rotaDaLista(obra.id, 'compras')}`, tipo: 'texto', largo: true })}
    </div>` }) : ''}
    ${secao(cidade ? `Lojas que atendem ${cidade}` : 'Lojas', todas.length ? lista(todas.map((l) => ({
      titulo: l.nome,
      sub: `${l.cidade ? `${l.cidade} - ${l.uf} · ` : ''}${l.categorias.map(regras.nomeDaCategoria).join(', ')} · ${l.entrega && l.entrega.propria ? `entrega em ${dias(l.prazoDias)}` : 'só retirada'}`,
      lado: l.frete ? `frete ${regras.textoDoPreco(l.frete, valor)}` : 'sem frete',
      selos: [seloDePiloto(l), l.exemplo ? seloDeExemplo() : ''],
      href: `#${rotaDaLoja(l.id)}`,
      icone: 'deposito',
      imagem: l.logo || undefined,
      dados: { loja: l.id },
    }))) : html`<p class="mudo">Nenhuma loja nesta cidade ainda.</p>`)}
    <div class="pilha-p">
      ${botao({ rotulo: 'Meus pedidos na loja', href: `#${ROTAS.pedidos}`, tipo: 'texto', icone: 'caixaComEtiqueta', largo: true })}
    </div>
    ${entradaDoLojista()}
    ${barra}
  </div>`);
  ctx.acoes({
    buscar: (_form, _e, v) => {
      const alvo = ctx.raiz.querySelector('[data-parte="resultado"]');
      if (alvo) alvo.innerHTML = resultadoHtml(String(v.busca || '').slice(0, 60)).toString();
    },
    por: acaoPor(ctx, contaId),
    ...acoesDoPasso(ctx, contaId),
  });
  return undefined;
}

/** 'loja-ver-<id>': a loja e o estoque dela. */
export async function renderVerLoja(ctx, id) {
  const contaId = conta(ctx);
  const doPainel = await lojaDoPainelSeLigado();
  soVer = Boolean(doPainel);
  if (!contaId && !doPainel) return semConta();
  const [{ config, valor }, loja] = await Promise.all([base(), servico.loja(id)]);
  if (!loja) return vazio({ icone: 'deposito', titulo: 'Loja não encontrada', acoes: botao({ rotulo: 'Ver as lojas', href: `#${ROTAS.loja}` }) });
  ctx.titulo(loja.nome);
  lembrarCarrinho(contaId);
  const barra = await barraDoCarrinho(contaId, valor);
  const porCategoria = Array.isArray(loja.secoes) && loja.secoes.length
    ? loja.secoes.map((c) => ({ c, itens: (loja.itens || []).filter((i) => i.secao === c.id) })).filter((g) => g.itens.length)
    : regras.CATEGORIAS.map((c) => ({ c, itens: (loja.itens || []).filter((i) => i.categoria === c.id) })).filter((g) => g.itens.length);
  const comAbas = Array.isArray(loja.secoes) && porCategoria.length > 1;
  ctx.mostrar(html`<div class="pilha loja" data-loja-ver="${loja.id}">
    ${doPainel ? html`${cabecaDoPainel(doPainel, 'vitrine')}${nota({ tipo: 'info', texto: 'Assim o cliente vê a sua loja no app. O que você tirar da vitrine no Estoque some daqui.' })}` : ''}
    ${recadoDaDemonstracao(config)}
    ${vitrineDaLoja(loja)}
    ${loja.exemplo ? html`<p>${seloDePiloto(loja)} ${seloDeExemplo()} <span class="mudo pequeno">${loja.textoDoExemplo || 'Loja inventada para a demonstração.'}</span></p>` : ''}
    <div class="pilha-p mudo pequeno">
      <p>${loja.entrega && loja.entrega.propria ? `Entrega própria${loja.entrega.raioKm ? ` até ${numero(loja.entrega.raioKm)} km` : ''}${loja.entrega.bairros && loja.entrega.bairros.length ? ` (${loja.entrega.bairros.join(', ')})` : ''}, em ${dias(loja.prazoDias)}.` : 'Não entrega.'} ${loja.retirada ? 'Dá para retirar na loja.' : ''}</p>
      <p>Frete: ${loja.frete ? regras.textoDoPreco(loja.frete, valor) : 'sem frete'}. ${loja.pedidoMinimo ? `Pedido mínimo: ${regras.textoDoPreco(loja.pedidoMinimo, valor)}.` : ''}</p>
    </div>
    ${comAbas ? html`<nav class="loja-abas" aria-label="Seções da loja" data-abas>${porCategoria.map((g) => html`<button type="button" class="loja-aba" data-acao="ir-secao" data-secao="${g.c.id}">${g.c.nome} <span class="mudo">${g.itens.length}</span></button>`)}</nav>` : ''}
    ${porCategoria.length ? porCategoria.map((g) => html`<div data-secao-da-loja="${g.c.id}">${secao(g.c.nome, html`${g.c.foto ? html`<figure class="loja-foto loja-foto-secao"><img src="${g.c.foto.src}" alt="${g.c.foto.texto || ''}" loading="lazy"><figcaption class="mudo pequeno">${g.c.foto.texto || ''}</figcaption></figure>` : ''}<ul class="loja-produtos">${g.itens.map((i) => linhaDoProduto(null, { ...i, loja: loja.id }, valor))}</ul>`)}</div>`) : html`<p class="mudo">Esta loja ainda não pôs o estoque.</p>`}
    ${loja.fotos && loja.fotos.length ? secao('Conheça a loja', fotosDaLoja(loja)) : ''}
    ${barra}
  </div>`);
  ctx.acoes({
    por: acaoPor(ctx, contaId),
    ...acoesDoPasso(ctx, contaId),
    'ir-secao': (el) => { const alvo = ctx.raiz.querySelector(`[data-secao-da-loja="${el.dataset.secao}"]`); if (alvo) alvo.scrollIntoView({ block: 'start' }); },
  });
  return undefined;
}

/** 'loja-produto-<loja>-<item>': um produto da loja. */
export async function renderProduto(ctx, lojaId, itemId) {
  const contaId = conta(ctx);
  const doPainel = await lojaDoPainelSeLigado();
  if (!contaId && !doPainel) return semConta();
  const [{ config, valor }, loja] = await Promise.all([base(), servico.loja(lojaId)]);
  const item = loja && (loja.itens || []).find((i) => i.id === itemId);
  if (!loja || !item) return vazio({ icone: 'deposito', titulo: 'Produto não encontrado', acoes: botao({ rotulo: 'Ir para a Loja do app', href: `#${ROTAS.loja}` }) });
  ctx.titulo(item.nome);
  const temEstoque = !item.acabou && item.quantidade > 0;
  ctx.mostrar(html`<div class="pilha loja" data-produto-ver="${item.id}">
    ${doPainel ? cabecaDoPainel(doPainel, 'vitrine') : ''}
    ${recadoDaDemonstracao(config)}
    <a class="loja-cabeca-mini${loja.logo ? ' loja-marca-tarja' : ''}" href="#${rotaDaLoja(loja.id)}">${logoDaLoja(loja)}<span><strong>${loja.nome}</strong><br><span class="pequeno">${loja.cidade ? `${loja.cidade} - ${loja.uf}` : ''}</span></span></a>
    <div class="loja-produto-ficha">
      ${figuraDoMaterial(item, { grande: true })}
      <h2>${item.nome}</h2>
      <p class="loja-preco-grande">${preco(item.preco, valor)}</p>
      <p class="mudo">Preço por ${item.unidade} · ${((loja.secoes || []).find((c) => c.id === item.secao) || {}).nome || regras.nomeDaCategoria(item.categoria)}</p>
      <p class="mudo pequeno">${temEstoque ? `Tem na loja: ${numero(item.quantidade)} (${item.unidade}).` : 'Acabou no estoque.'} ${loja.entrega && loja.entrega.propria ? `Entrega em ${dias(loja.prazoDias)}.` : ''} ${loja.retirada ? 'Dá para retirar na loja.' : ''}</p>
      <p class="mudo pequeno">${item.precoDeExemplo ? 'Preço de exemplo (estimativa de varejo). ' : 'Preço da tabela de referência do app. '}Demonstração: 1 Tijolo do app vale ${regras.textoDoPreco(valor, valor).replace(/^.*\((.*)\)$/, '$1')}.</p>
    </div>
    ${temEstoque && !doPainel ? html`<form class="pilha" data-acao="por-qtd" novalidate>
      ${campo({ nome: 'quantidade', rotulo: `Quantidade (${item.unidade})`, tipo: 'number', modo: 'decimal', valor: '10' })}
      ${botao({ rotulo: 'Pôr no carrinho', envia: true, icone: 'sacolaDeCompras', largo: true })}
    </form>` : ''}
    ${doPainel ? botao({ rotulo: 'Voltar para a vitrine', href: `#${rotaDaLoja(loja.id)}`, tipo: 'texto', largo: true }) : botao({ rotulo: 'Ver o carrinho', href: `#${ROTAS.carrinho}`, tipo: 'texto', largo: true })}
  </div>`);
  ctx.acoes({
    'por-qtd': (_f, _e, v) => {
      const q = Number(String(v.quantidade || '').replace(',', '.'));
      if (!(q > 0)) { aviso('Escreva a quantidade.', { tipo: 'erro' }); return; }
      servico.porNoCarrinho(contaId, [{ loja: loja.id, item: item.id, quantidade: q }]);
      aviso('Foi para o carrinho.', { tipo: 'ok' });
      ctx.ir(ROTAS.carrinho);
    },
  });
  return undefined;
}

// ───────────────────────── Comprar esta lista ─────────────────────────

export async function linhasDaFonte(obraId, fonte) {
  if (fonte === 'compras') {
    const pedidos = await dados.listar('pedidos', { obra: obraId });
    return pedidos.filter((p) => !p.removido && ['pedido', 'cotando'].includes(p.situacao))
      .flatMap((p) => (p.itens || []).map((l) => ({ descricao: l.descricao, unidade: l.unidade, quantidade: l.quantidade, item: l.item || null })));
  }
  const [itens, etapas] = await Promise.all([dados.listar('itens', { obra: obraId }), fonte === 'mes' ? dados.listar('etapas', { obra: obraId }) : []]);
  let vivos = itens.filter((i) => !i.removido && i.ativo !== false && i.categoria !== 'mao-de-obra' && Number(i.quantidade) > 0);
  if (fonte === 'mes') {
    const mes = tempo.mesLocal();
    const doMes = new Set(etapas.filter((e) => String(e.inicioPrevisto || '').slice(0, 7) <= mes && String(e.fimPrevisto || e.inicioPrevisto || '').slice(0, 7) >= mes).map((e) => e.id));
    if (doMes.size) vivos = vivos.filter((i) => doMes.has(i.etapa));
  }
  // O mesmo material em várias etapas vira uma linha só.
  const juntas = new Map();
  for (const i of vivos) {
    const chave = `${regras.normalizarTexto(i.descricao)}|${regras.unidadeNormal(i.unidade) || i.unidade}`;
    const j = juntas.get(chave);
    if (j) j.quantidade += Number(i.quantidade);
    else juntas.set(chave, { descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade), item: i.id });
  }
  return [...juntas.values()];
}

/** 'loja-lista-<obra>-<fonte>': casa a lista da obra com o estoque das lojas da cidade. */
export async function renderLista(ctx, obraId, fonte) {
  const contaId = conta(ctx);
  if (!contaId) return semConta();
  if (!Object.hasOwn(FONTES, fonte)) return vazio({ icone: 'caderneta', titulo: 'Lista não encontrada', acoes: botao({ rotulo: 'Ir para a Loja do app', href: `#${ROTAS.loja}` }) });
  const perm = await permissoes.contexto(obraId).catch(() => null);
  if (!perm || !perm.obra || !perm.atuante) return vazio({ icone: 'caderneta', titulo: 'Obra não encontrada', texto: 'Abra a obra e tente de novo.' });
  const obra = perm.obra;
  // Estimativa primeiro (js/nucleo/fase.js): comprar a lista é da obra iniciada (o mesmo recado do portão das rotas).
  if (emEstimativa(obra)) {
    return vazio({
      icone: 'placaDeObra', titulo: DEPOIS_DE_INICIAR.titulo, texto: DEPOIS_DE_INICIAR.texto,
      acoes: botao({ rotulo: DEPOIS_DE_INICIAR.voltar, href: `#obra-${obra.id}`, icone: 'placaDeObra' }),
      dados: { 'depois-de-iniciar': `loja-lista-${obra.id}-${fonte}` },
    });
  }
  const { config, valor } = await base();
  const [linhas, lojas] = await Promise.all([linhasDaFonte(obraId, fonte), servico.lojas({ cidade: obra.cidade, uf: obra.uf })]);
  ctx.titulo(`Comprar: ${FONTES[fonte]}`);
  if (!linhas.length) {
    return html`<div class="pilha loja">${recadoDaDemonstracao(config)}${vazio({ icone: 'caderneta', titulo: 'Nada para comprar nesta lista', texto: 'Quando a obra tiver material na lista, ele aparece aqui.', acoes: botao({ rotulo: 'Ir para a Loja do app', href: `#${ROTAS.loja}`, tipo: 'secundario' }) })}</div>`;
  }
  const casamento = regras.casarLista(linhas, lojas.map((l) => ({ loja: l, itens: l.itens })));
  const divisao = regras.dividirEntreLojas(casamento);
  const parteHtml = (l, indice) => html`<div class="loja-parte-da-lista"${l.loja.piloto ? ' data-loja-piloto' : ''}>${l.loja.logo ? html`<div class="loja-cabeca-mini loja-marca-tarja">${logoDaLoja(l.loja)}<span><strong>${l.loja.nome}</strong><br><span class="pequeno">${l.loja.cidade} - ${l.loja.uf}${l.loja.entrega && l.loja.entrega.raioKm ? ` · entrega até ${numero(l.loja.entrega.raioKm)} km` : ''}</span><br>${seloDePiloto(l.loja)} ${l.loja.exemplo ? seloDeExemplo() : ''}</span></div>` : ''}${cartao({
    icone: 'deposito',
    destaque: l.loja.piloto === true,
    titulo: l.loja.logo ? `Tem ${l.achados.length} de ${linhas.length} da lista` : l.loja.nome,
    sub: `${l.loja.logo ? '' : `Tem ${l.achados.length} de ${linhas.length} · `}${regras.textoDoPreco(l.total, valor)} · ${l.loja.frete ? `frete ${regras.textoDoPreco(l.loja.frete, valor)}` : 'sem frete'} · ${dias(l.loja.prazoDias)}${!l.loja.logo && l.loja.entrega && l.loja.entrega.raioKm ? ` · até ${numero(l.loja.entrega.raioKm)} km` : ''}`,
    selos: !l.loja.logo && l.loja.exemplo ? seloDeExemplo() : '',
    conteudo: html`<ul class="loja-produtos">${l.achados.map((a) => html`<li class="loja-produto">${figuraDoMaterial(a.item)}<div class="loja-produto-texto"><strong>${a.item.nome}</strong><span class="mudo pequeno">${numero(a.quantidade)} ${a.item.unidade} · ${preco(regras.totalDaLinha(a.item.preco, a.quantidade), valor)}${a.parcial ? ' · a loja não tem tudo' : ''}</span></div></li>`)}</ul>`,
    rodape: botao({ rotulo: 'Pôr no carrinho o que esta loja tem', acao: 'por-loja', dados: { indice: String(indice) }, tipo: indice === 0 ? 'primario' : 'secundario', largo: true }),
 
  })}</div>`;
  ctx.mostrar(html`<div class="pilha loja" data-comprar-lista="${fonte}">
    ${recadoDaDemonstracao(config)}
    <p class="mudo">Da obra <strong>${obra.nome || 'sem nome'}</strong>: ${linhas.length} material(is). O app achou nas lojas de ${obra.cidade || 'perto'} o que casa pelo nome e pela unidade.</p>
    <div data-lojas-da-lista>${casamento.porLoja.map(parteHtml)}</div>
    ${divisao.length > 1 ? cartao({ icone: 'sacolaDeCompras', titulo: 'Dividir entre as lojas', sub: `Cada material na loja mais barata: ${divisao.length} pedidos, ${regras.textoDoPreco(divisao.reduce((t, g) => t + g.total, 0), valor)} sem frete.`, rodape: botao({ rotulo: 'Dividir e pôr no carrinho', acao: 'dividir', tipo: 'secundario', largo: true }) }) : ''}
    ${secao('Sem loja agora', casamento.semLoja.length
      ? html`<ul class="loja-produtos" data-sem-loja="${casamento.semLoja.length}">${casamento.semLoja.map((s) => html`<li class="loja-produto">${figuraDoMaterial(s.linha)}<div class="loja-produto-texto"><strong>${s.linha.descricao}</strong><span class="mudo pequeno">${numero(s.linha.quantidade)} ${s.linha.unidade}</span></div></li>`)}</ul>`
      : html`<p class="mudo" data-sem-loja="0">Todas as lojas juntas têm tudo.</p>`)}
  </div>`);
  const por = (achados) => {
    servico.porNoCarrinho(contaId, achados.map((a) => ({ loja: a.item.loja, item: a.item.id, quantidade: a.quantidade, itemDaObra: a.linha.item || null })), { obra: obraId });
    ctx.ir(ROTAS.carrinho);
  };
  ctx.acoes({
    'por-loja': (el) => por(casamento.porLoja[Number(el.dataset.indice)].achados),
    dividir: () => por(divisao.flatMap((g) => g.achados)),
  });
  return undefined;
}

// ───────────────────────── carrinho e Fechar ─────────────────────────

/** 'loja-carrinho' */
export async function renderCarrinho(ctx) {
  const contaId = conta(ctx);
  if (!contaId) return semConta();
  const { config, valor } = await base();
  let tipo = 'entrega';
  let montado = await servico.carrinhoMontado(contaId, tipo);
  const s = await servico.saldo(contaId);
  // O endereço da obra já vem no campo (revisão de uso, rodada 2, item 10); a pessoa muda se for outro lugar.
  const { obra: daObra } = await cidadeDaPessoa();
  const enderecoDaObra = daObra && daObra.endereco
    ? [daObra.endereco, daObra.cidade ? `${daObra.cidade}${daObra.uf ? ` - ${daObra.uf}` : ''}` : ''].filter(Boolean).join(', ').slice(0, 300) : '';
  if (!montado.partes.length) {
    return html`<div class="pilha loja">${recadoDaDemonstracao(config)}${vazio({ icone: 'sacolaDeCompras', titulo: 'O carrinho está vazio', texto: 'Procure o material ou compre a lista da obra.', acoes: botao({ rotulo: 'Ir para a Loja do app', href: `#${ROTAS.loja}` }) })}</div>`;
  }
  const chave = montado.chave;
  const todasEntregam = () => montado.partes.every((p) => p.loja.entrega && p.loja.entrega.propria);
  if (!todasEntregam()) {
    tipo = 'retirada';
    montado = await servico.carrinhoMontado(contaId, tipo);
  }
  const totalGeral = () => montado.partes.reduce((t, p) => t + p.contas.total, 0);
  const resumo = (quer) => {
    const r = regras.repartirPagamento(montado.partes.map((p) => p.contas.total), { saldo: s.pagaLoja, tijolos: quer, valorDoTijolo: valor });
    if (!r.ok) return html`<p class="campo-erro" data-resumo-do-pagamento="erro">${r.motivo === 'saldo' ? TEXTO_DO_MOTIVO.saldo : TEXTO_DO_MOTIVO.quantidadeTijolos}</p>`;
    return html`<p data-resumo-do-pagamento="${r.tijolos}-${r.pix}"><strong>${r.tijolos ? `${tijolos(r.tijolos, valor)} do saldo` : 'Nada do saldo'}</strong> + <strong>${regras.textoDoPreco(r.pix, valor).replace(/^.*\((.*)\)$/, '$1')} no Pix</strong></p>`;
  };
  const maximo = regras.repartirPagamento(montado.partes.map((p) => p.contas.total), { saldo: s.pagaLoja, tijolos: 'tudo', valorDoTijolo: valor }).maximo;
  const parteHtml = (p) => cartao({
    imagem: p.loja.logo || '',
    icone: 'deposito',
    titulo: p.loja.nome,
    selos: p.loja.exemplo ? seloDeExemplo() : '',
    conteudo: html`<ul class="loja-produtos">${p.linhas.map((l) => html`<li class="loja-produto" data-no-carrinho="${l.item}">
      ${figuraDoMaterial(l.produto)}<div class="loja-produto-texto"><strong>${l.produto.nome}</strong><span class="mudo pequeno">${preco(l.preco, valor)} por ${l.produto.unidade}${l.quantidade < l.pedida ? ` · a loja tem só ${numero(l.quantidade)}` : ''}</span></div>
      <label class="loja-quantidade"><span class="so-leitor">Quantidade de ${l.produto.nome}</span><input class="entrada" type="number" inputmode="decimal" min="0" step="any" value="${String(l.quantidade)}" data-mudou="quantidade" data-loja="${p.loja.id}" data-item="${l.item}"></label>
    </li>`)}</ul>
    <div class="pilha-p">
      <p class="lado entre"><span class="mudo">Itens</span><span>${regras.textoDoPreco(p.contas.itens, valor)}</span></p>
      <p class="lado entre"><span class="mudo">Frete</span><span>${p.contas.frete ? regras.textoDoPreco(p.contas.frete, valor) : 'sem frete'}</span></p>
      <p class="lado entre"><strong>Total</strong><strong data-total-da-loja="${p.loja.id}">${regras.textoDoPreco(p.contas.total, valor)}</strong></p>
      ${p.contas.abaixoDoMinimo ? html`<p class="campo-erro">Pedido mínimo desta loja: faltam ${regras.textoDoPreco(p.contas.falta, valor)}.</p>` : ''}
      <p class="mudo pequeno" data-chega-ate="${p.loja.id}">Chega até ${chegaAte(p.loja.prazoDias, tempo.diaLocal())} (prazo da loja: ${dias(p.loja.prazoDias)}).</p>
    </div>`,
  });
  ctx.mostrar(html`<div class="pilha loja" data-carrinho="${chave}">
    ${recadoDaDemonstracao(config)}
    <div data-parte="partes">${montado.partes.map(parteHtml)}</div>
    <form class="pilha" data-acao="fechar" novalidate>
      <fieldset class="pilha-p">
        <legend class="campo-rotulo">Como recebe</legend>
        ${todasEntregam() ? html`<label class="campo campo-marca"><input type="radio" name="tipo" value="entrega" data-mudou="tipo" checked><span>Entrega</span></label>` : ''}
        <label class="campo campo-marca"><input type="radio" name="tipo" value="retirada" data-mudou="tipo"${todasEntregam() ? '' : ' checked'}><span>Retirar na loja</span></label>
      </fieldset>
      <div data-parte="endereco"${todasEntregam() ? '' : ' hidden'}>
        ${campo({ nome: 'endereco', rotulo: 'Endereço da entrega', completar: 'street-address', valor: enderecoDaObra, dica: enderecoDaObra ? 'O da obra. Mude se for outro lugar.' : 'Vai só para a loja deste pedido.' })}
        <p class="campo-erro" data-erro-do-endereco role="alert" hidden>Escreva o endereço da entrega.</p>
      </div>
      <fieldset class="pilha-p">
        <legend class="campo-rotulo">Como paga</legend>
        ${linhaDoSaldo(s, valor)}
        ${campo({ nome: 'tijolos', rotulo: `Tijolos do saldo para usar (até ${numero(maximo, 0)})`, tipo: 'number', modo: 'numeric', valor: String(maximo) })}
        <div class="lado">
          ${botao({ rotulo: 'Usar o saldo que dá', acao: 'saldo-tudo', tipo: 'texto' })}
          ${botao({ rotulo: 'Pagar tudo no Pix', acao: 'so-pix', tipo: 'texto' })}
        </div>
        <div data-parte="resumo">${resumo(maximo)}</div>
        <p class="mudo pequeno">Total de tudo: <strong data-total-geral="${totalGeral()}">${regras.textoDoPreco(totalGeral(), valor)}</strong>. Pix de demonstração: nada é cobrado.</p>
      </fieldset>
      <p class="campo-erro" data-erro-do-fechar role="alert" hidden></p>
      ${acaoPrincipal(botao({ rotulo: 'Fechar e pagar', envia: true, icone: 'certo', largo: true, dados: { fechar: '' } }))}
    </form>
    ${botao({ rotulo: 'Esvaziar o carrinho', acao: 'esvaziar', tipo: 'texto', largo: true })}
  </div>`);
  const campoTijolos = () => ctx.raiz.querySelector('input[name="tijolos"]');
  const mostrarResumo = () => {
    const bruto = String(campoTijolos().value || '').trim();
    const alvo = ctx.raiz.querySelector('[data-parte="resumo"]');
    alvo.innerHTML = resumo(bruto === '' ? 'nada' : Number(bruto)).toString();
  };
  ctx.raiz.querySelector('input[name="tijolos"]').addEventListener('input', mostrarResumo);
  ctx.acoes({
    quantidade: (el) => {
      servico.quantidadeNoCarrinho(contaId, el.dataset.loja, el.dataset.item, Math.max(0, Number(String(el.value).replace(',', '.')) || 0));
      ctx.atualizar();
    },
    tipo: async (el) => {
      tipo = el.value === 'retirada' ? 'retirada' : 'entrega';
      ctx.raiz.querySelector('[data-parte="endereco"]').hidden = tipo !== 'entrega';
      montado = await servico.carrinhoMontado(contaId, tipo);
      ctx.raiz.querySelector('[data-parte="partes"]').innerHTML = montado.partes.map(parteHtml).map(String).join('');
      mostrarResumo();
    },
    'saldo-tudo': () => { campoTijolos().value = String(regras.repartirPagamento(montado.partes.map((p) => p.contas.total), { saldo: s.pagaLoja, tijolos: 'tudo', valorDoTijolo: valor }).maximo); mostrarResumo(); },
    'so-pix': () => { campoTijolos().value = '0'; mostrarResumo(); },
    esvaziar: async () => {
      if (!(await confirmar({ titulo: 'Esvaziar o carrinho?', sim: 'Esvaziar', nao: 'Voltar' }))) return;
      servico.esvaziarCarrinho(contaId);
      ctx.atualizar();
    },
    fechar: async (_form, _e, v) => {
      const erro = ctx.raiz.querySelector('[data-erro-do-fechar]');
      const bruto = String(v.tijolos || '').trim();
      const quer = bruto === '' ? 'nada' : Number(bruto);
      const r = await servico.fechar(contaId, { chave, entrega: { tipo: v.tipo === 'retirada' ? 'retirada' : 'entrega', endereco: v.endereco }, tijolos: quer });
      const campoEndereco = ctx.raiz.querySelector('input[name="endereco"]');
      const erroDoEndereco = ctx.raiz.querySelector('[data-erro-do-endereco]');
      if (campoEndereco) campoEndereco.removeAttribute('aria-invalid');
      if (erroDoEndereco) erroDoEndereco.hidden = true;
      if (!r.ok && r.motivo === 'endereco' && campoEndereco) {
        // O erro fica junto do campo, que ganha a borda vermelha e o cursor (revisão de uso, rodada 2, item 10).
        campoEndereco.setAttribute('aria-invalid', 'true');
        if (erroDoEndereco) erroDoEndereco.hidden = false;
        erro.hidden = true;
        campoEndereco.scrollIntoView({ block: 'center' });
        campoEndereco.focus({ preventScroll: true });
        return;
      }
      if (!r.ok) {
        erro.textContent = r.motivo === 'quantidade' ? TEXTO_DO_MOTIVO.quantidadeTijolos : (TEXTO_DO_MOTIVO[r.motivo] || 'Não deu para fechar. Tente de novo.');
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      aviso(r.repetido ? 'Este pedido já estava feito: nada foi cobrado de novo.' : 'Pedido feito. Pix de demonstração: nada foi cobrado.', { tipo: 'ok' });
      ctx.ir(r.pedidos.length === 1 ? rotaDoPedido(r.pedidos[0].id) : ROTAS.pedidos);
    },
  });
  return undefined;
}

// ───────────────────────── meus pedidos ─────────────────────────

/** 'loja-pedidos' */
export async function renderPedidos(ctx) {
  const contaId = conta(ctx);
  if (!contaId) return semConta();
  const { config, valor } = await base();
  const pedidos = servico.pedidosDoCliente(contaId);
  return html`<div class="pilha loja" data-pedidos-na-loja="${pedidos.length}">
    ${recadoDaDemonstracao(config)}
    ${pedidos.length ? lista(pedidos.map((p) => ({
      titulo: p.lojaNome,
      sub: `${regras.NOMES_DAS_SITUACOES[p.situacao]} · ${p.itens.length} produto(s)`,
      lado: regras.textoDoPreco(regras.totalDoPedido(p), valor),
      icone: 'caixaComEtiqueta',
      href: `#${rotaDoPedido(p.id)}`,
      dados: { pedido: p.id },
    }))) : vazio({ icone: 'caixaComEtiqueta', titulo: 'Nenhum pedido na loja ainda', acoes: botao({ rotulo: 'Ir para a Loja do app', href: `#${ROTAS.loja}` }) })}
  </div>`;
}

async function registrarNaObra(compra) {
  const perm = await permissoes.contexto(compra.obra).catch(() => null);
  if (!perm || !perm.obra || !perm.atuante || !perm.pode('registrarCompra')) throw new Error('quem deu o "Recebi" não registra compra nesta obra');
  if (await dados.ler('compras', compra.id)) return;
  await dados.gravar('compras', { ...compra, tabelaMes: mesDaTabelaDaObra(perm.obra) || null });
}

/** As ações da loja de exemplo, feitas pelo cliente para ver o caminho inteiro (demonstração). */
function caixaDaLojaDeExemplo(pedido) {
  const daLoja = regras.acoesPossiveis(pedido, 'loja').filter((a) => a !== 'ajustar');
  const podeAjustar = regras.acoesPossiveis(pedido, 'loja').includes('ajustar');
  if (!daLoja.length && !podeAjustar) return '';
  return cartao({
    titulo: 'Fazer de conta que a loja respondeu',
    sub: 'A loja é de exemplo: toque para ver o próximo passo.',
    selos: seloDeExemplo(),
    conteudo: html`<div class="pilha-p" data-loja-de-exemplo>
      ${daLoja.map((a) => botao({ rotulo: `A loja: ${regras.NOMES_DAS_ACOES[a].toLowerCase()}`, acao: 'loja-faz', dados: { faz: a }, tipo: 'secundario', largo: true }))}
      ${podeAjustar ? formularioDoAjuste(pedido) : ''}
    </div>`,
  });
}

/** 'loja-pedido-<id>': acompanhar o pedido. */
export async function renderPedido(ctx, id) {
  const contaId = conta(ctx);
  if (!contaId) return semConta();
  const { config, valor } = await base();
  const pedido = servico.pedido(id);
  if (!pedido || pedido.conta !== contaId) return vazio({ icone: 'caixaComEtiqueta', titulo: 'Pedido não encontrado', acoes: botao({ rotulo: 'Meus pedidos na loja', href: `#${ROTAS.pedidos}` }) });
  ctx.titulo(pedido.lojaNome);
  // Aberto, o pedido sai da linha "o pedido mudou" da tela inicial até mudar de novo (rodada 2).
  marcarPedidoVisto(pedido);
  const acoes = regras.acoesPossiveis(pedido, 'cliente');
  const principal = acoes.includes('recebi') ? 'recebi' : (acoes.includes('aceitar') ? 'aceitar' : null);
  ctx.mostrar(html`<div class="pilha loja" data-pedido-cliente="${pedido.id}">
    ${recadoDaDemonstracao(config)}
    <p class="lado entre">${etiquetaDaSituacao(pedido)}${pedido.lojaExemplo ? seloDeExemplo() : ''}</p>
    ${pedido.situacao === 'ajustado' ? nota({ tipo: 'alerta', texto: 'A loja não tem tudo e mudou a quantidade. Aceite o total novo (a diferença volta) ou cancele (tudo volta).' }) : ''}
    ${pedido.problema && pedido.problema.situacao === 'aberto' ? nota({ tipo: 'alerta', titulo: 'Problema avisado.', texto: html`${pedido.problema.texto} A loja foi avisada; o repasse a ela fica parado até resolver.` }) : ''}
    ${pedido.problema && Array.isArray(pedido.problema.fotos) && pedido.problema.fotos.length ? html`<div class="loja-fotos-do-problema" data-fotos-do-problema="${pedido.problema.fotos.length}">${pedido.problema.fotos.map((id) => html`<img alt="Foto do problema" data-foto-do-problema="${id}">`)}</div>` : ''}
    ${secao('Itens', itensDoPedido(pedido, valor))}
    ${contasDoPedido(pedido, valor)}
    <p class="mudo pequeno">${pedido.entrega.tipo === 'entrega' ? html`Entrega em: ${pedido.entrega.endereco}` : 'Retirar na loja.'}</p>
    ${pedido.entrega.tipo === 'entrega' && ['novo', 'ajustado', 'confirmado', 'separando', 'saiu'].includes(pedido.situacao)
    ? html`<p data-chega-ate-pedido><strong>Chega até ${chegaAte(pedido.prazoDias, pedido.criadoEm)}</strong> <span class="mudo pequeno">(prazo da loja: ${dias(pedido.prazoDias ?? 1)})</span></p>` : ''}
    ${pedido.compraNaObra ? nota({ tipo: 'ok', texto: 'A compra entrou na obra, em Compras.' }) : ''}
    ${pedido.brinde ? html`<p class="mudo pequeno" data-brinde="${pedido.brinde}">Brinde: ${regras.textoDeTijolos(pedido.brinde)} para usar no app (não pagam loja).</p>` : ''}
    ${secao('Andamento', linhaDoTempo(pedido))}
    ${pedido.lojaExemplo ? caixaDaLojaDeExemplo(pedido) : (regras.SITUACOES_FINAIS.includes(pedido.situacao) ? '' : html`<p class="mudo pequeno">A loja responde em "Sou loja".</p>`)}
    <div class="pilha-p" data-acoes-do-cliente>
      ${principal ? acaoPrincipal(botao({ rotulo: regras.NOMES_DAS_ACOES[principal], acao: 'cliente-faz', dados: { faz: principal }, icone: 'certo', largo: true })) : ''}
      ${acoes.filter((a) => a !== principal).map((a) => botao({ rotulo: regras.NOMES_DAS_ACOES[a], acao: 'cliente-faz', dados: { faz: a }, tipo: a === 'cancelar' ? 'perigo' : 'secundario', largo: true }))}
    </div>
  </div>`);
  // As fotos do problema, lidas do aparelho depois de desenhar.
  const enderecos = [];
  ctx.aoSair(() => { for (const u of enderecos) URL.revokeObjectURL(u); });
  for (const img of ctx.raiz.querySelectorAll('img[data-foto-do-problema]')) {
    dados.lerArquivo(img.dataset.fotoDoProblema).then((blob) => {
      if (!blob || !img.isConnected) return;
      const u = URL.createObjectURL(blob);
      enderecos.push(u);
      img.src = u;
    }).catch(() => {});
  }
  const agir = async (acao, quem, extra = {}) => {
    const r = await servico.agir(pedido.id, acao, { quem, ...extra, quemId: contaId, quemNome: ctx.conta.nome || '', registrarNaObra });
    if (!r.ok) {
      aviso(TEXTO_DO_MOTIVO[r.motivo] || 'Não deu certo. Tente de novo.', { tipo: 'erro' });
      return;
    }
    if (r.devolvido && (r.devolvido.tijolos || r.devolvido.pix)) aviso(`Voltou: ${r.devolvido.tijolos ? `${regras.textoDeTijolos(r.devolvido.tijolos)} para o saldo` : ''}${r.devolvido.tijolos && r.devolvido.pix ? ' e ' : ''}${r.devolvido.pix ? 'o resto no Pix (demonstração)' : ''}.`, { tipo: 'ok' });
    else if (acao === 'recebi') aviso(r.pedido.compraNaObra ? 'Recebido. A compra entrou na obra.' : 'Recebido.', { tipo: 'ok' });
    ctx.atualizar();
  };
  ctx.acoes({
    'cliente-faz': async (el) => {
      const acao = el.dataset.faz;
      if (acao === 'problema') {
        const texto = await perguntar({ titulo: 'Avisar um problema', rotulo: 'O que aconteceu?', tipo: 'textarea', linhas: 3, sim: 'Continuar' });
        if (!texto) return;
        // Até 3 fotos (rodada 2): a foto é a prova do que chegou quebrado ou faltando. Ficam neste aparelho.
        const fotos = [];
        if (await confirmar({ titulo: 'Pôr fotos do problema?', texto: `Até ${regras.FOTOS_DO_PROBLEMA} fotos ajudam a loja a resolver.`, sim: 'Escolher fotos', nao: 'Avisar sem foto' })) {
          const escolha = await escolherArquivo({ aceita: 'image/*', varios: true });
          const arquivos = (Array.isArray(escolha) ? escolha : [escolha]).filter((a) => a && /^image\//.test(a.type || ''));
          if (arquivos.length > regras.FOTOS_DO_PROBLEMA) aviso(`Vão só as ${regras.FOTOS_DO_PROBLEMA} primeiras fotos.`, { tipo: 'info' });
          for (const arquivo of arquivos.slice(0, regras.FOTOS_DO_PROBLEMA)) fotos.push(await dados.gravarArquivo(await reduzirImagem(arquivo), { nome: 'problema-na-loja' }));
        }
        await agir('problema', 'cliente', { texto, fotos });
        return;
      }
      if (acao === 'recebi' && !(await confirmar({
        titulo: 'Conferiu a quantidade e se nada veio quebrado?',
        texto: 'Depois do "Recebi", o pagamento vai para a loja. Se faltou ou quebrou, volte e use "Avisar um problema".',
        sim: 'Conferi, recebi',
        nao: 'Voltar',
      }))) return;
      if (acao === 'cancelar' && !(await confirmar({ titulo: 'Cancelar o pedido?', texto: 'Tudo o que foi pago volta.', sim: 'Cancelar o pedido', nao: 'Voltar', perigo: true }))) return;
      await agir(acao, 'cliente');
    },
    'loja-faz': (el) => agir(el.dataset.faz, 'loja'),
    ajustar: (_f, _e, v) => agir('ajustar', 'loja', { quantidades: quantidadesDoAjuste(pedido, v) }),
  });
  return undefined;
}
