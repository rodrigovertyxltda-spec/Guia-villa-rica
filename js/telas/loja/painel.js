// A Loja do app, o PAINEL DO LOJISTA (link "#painel-loja", pedido do dono de 12/12/2026): o link só da loja piloto,
// para o dono dela ver o lado da loja. Com o modo painel ligado (js/app.js), o app mostra só as telas da loja, sem o
// cabeçalho e a barra do app de obra: cada tela traz no alto a marca da loja, as etiquetas "Loja piloto" e
// "demonstração", a navegação (Painel, Pedidos, Estoque, Repasses, Ver minha vitrine) e "Sair do painel".
// O painel: cartões grandes (novos, a separar, saindo para entrega, vendas da semana, repasse a receber), o gráfico de
// vendas dos últimos 7 dias (barras em SVG feitas à mão), os mais vendidos, o estoque baixo (com ajuste na hora) e os
// últimos pedidos com o botão do próximo passo. Tudo em DEMONSTRAÇÃO (js/servicos/loja.js).

import * as servico from '../../servicos/loja.js';
import * as regras from '../../nucleo/loja.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { html, botao, secao, aviso, numero, selo, vazio, campo, cartao, icone } from '../../ui.js';
import { ROTAS, base, recadoDaDemonstracao, etiquetaDaSituacao, rotaDaLoja, rotaDoRecebido, logoDaLoja, seloDePiloto, valorInteiro, TEXTO_DO_MOTIVO } from './comum.js';

export const ROTA_DO_PAINEL = 'painel-loja';
export const ROTA_PARA_SAIR = 'sair-do-painel';

const ABAS = Object.freeze([
  { id: 'painel', rotulo: 'Painel', rota: ROTA_DO_PAINEL },
  { id: 'pedidos', rotulo: 'Pedidos', rota: ROTAS.recebidos },
  { id: 'estoque', rotulo: 'Estoque', rota: ROTAS.estoque },
  { id: 'repasses', rotulo: 'Extrato e repasses', rota: ROTAS.repasses },
  { id: 'vitrine', rotulo: 'Ver minha vitrine', rota: null },
]);

/**
 * "Sou loja" (pedido do dono, 12/12/2026; o mesmo nome do grupo Material desde a rodada 2): a entrada visível do painel do lojista dentro da Loja. Leva ao mesmo
 * "#painel-loja" do link do lojista: entra como a loja piloto, em demonstração, neste aparelho.
 */
export function entradaDoLojista() {
  return html`<div data-entrada-do-lojista>${cartao({ icone: 'balcaoDaLoja', titulo: 'Sou loja', sub: 'O painel da loja (demonstração)', rodape: botao({ rotulo: 'Abrir o painel da loja', href: `#${ROTA_DO_PAINEL}`, tipo: 'secundario', icone: 'balcaoDaLoja', largo: true, dados: { 'abrir-painel-da-loja': '' } }) })}</div>`;
}

/** O alto de toda tela do painel: a loja, as etiquetas, a navegação e "Sair do painel". */
export function cabecaDoPainel(loja, ativa) {
  if (!loja) return '';
  return html`<header class="painel-cabeca" data-painel-cabeca data-marca="${loja.origem || loja.id}">
    <div class="painel-marca">
      ${logoDaLoja(loja, 'painel-logo')}
      <div class="painel-marca-texto">
        <h1 class="painel-nome">${loja.nome}</h1>
        <span>${loja.cidade}${loja.uf ? ` - ${loja.uf}` : ''} · painel da loja</span>
        <span class="painel-selos">${seloDePiloto(loja)} ${selo('exemplo', 'demonstração')}</span>
      </div>
      <a class="painel-sair" href="#${ROTA_PARA_SAIR}" data-sair-do-painel>${icone('sair')}<span>Sair</span></a>
    </div>
    <nav class="painel-nav" aria-label="Painel da loja">
      ${ABAS.map((a) => html`<a class="painel-aba${a.id === ativa ? ' painel-aba-ativa' : ''}" href="#${a.rota || rotaDaLoja(loja.origem || loja.id)}"${a.id === ativa ? ' aria-current="page"' : ''} data-aba-do-painel="${a.id}">${a.rotulo}</a>`)}
    </nav>
  </header>`;
}

/** O fim de toda tela do painel: o mesmo "Sair", grande, para quem rolou até embaixo. */
export function rodapeDoPainel(loja) {
  if (!loja) return '';
  return html`<div class="painel-rodape" data-painel-rodape>${botao({ rotulo: 'Sair do painel e voltar ao app', href: `#${ROTA_PARA_SAIR}`, icone: 'sair', tipo: 'secundario', largo: true, dados: { 'sair-do-painel-embaixo': '' } })}</div>`;
}

/** A loja do painel, se o modo painel está ligado (ou null). */
export async function lojaDoPainelSeLigado() {
  return servico.painelLigado() ? servico.lojaDoPainel() : null;
}

const reais = (centavos) => formatarReais(Math.round(centavos));
const DIAS_DA_SEMANA = Object.freeze(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']);
const diaCurto = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const nomeDoDia = (dia) => DIAS_DA_SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];

function cartaoGrande({ titulo, valor, sub, href, tom, dado }) {
  return html`<a class="painel-cartao${tom ? ` painel-cartao-${tom}` : ''}" href="${href}" data-cartao-do-painel="${dado}">
    <span class="painel-cartao-titulo">${titulo}</span>
    <strong class="painel-cartao-valor" data-valor>${valor}</strong>
    ${sub ? html`<span class="painel-cartao-sub">${sub}</span>` : ''}
  </a>`;
}

/** O gráfico das vendas dos 7 dias: barras em SVG, o valor em cima e o dia embaixo. */
function grafico(dias) {
  const L = 340;
  const A = 170;
  const topo = 26;
  const base = 136;
  const maior = Math.max(1, ...dias.map((d) => d.total));
  const passo = L / dias.length;
  const largura = Math.min(30, passo - 12);
  const curto = (c) => (c >= 100000 ? `${numero(c / 100000, 1)} mil` : numero(Math.round(c / 100), 0));
  const barras = dias.map((d, i) => {
    const h = d.total ? Math.max(3, Math.round(((base - topo) * d.total) / maior)) : 0;
    const x = Math.round(i * passo + (passo - largura) / 2);
    const hoje = i === dias.length - 1;
    return html`<g data-dia="${d.dia}" data-total="${d.total}">
      <title>${nomeDoDia(d.dia)} ${diaCurto(d.dia)}: ${reais(d.total)} em ${d.pedidos} pedido(s)</title>
      ${h ? html`<rect x="${x}" y="${base - h}" width="${largura}" height="${h}" rx="4" class="painel-barra${hoje ? ' painel-barra-hoje' : ''}"></rect>` : html`<rect x="${x}" y="${base - 2}" width="${largura}" height="2" class="painel-barra-zero"></rect>`}
      <text x="${x + largura / 2}" y="${base - h - 6}" text-anchor="middle" class="painel-grafico-valor">${d.total ? curto(d.total) : '0'}</text>
      <text x="${x + largura / 2}" y="${base + 16}" text-anchor="middle" class="painel-grafico-dia">${hoje ? 'hoje' : nomeDoDia(d.dia)}</text>
      <text x="${x + largura / 2}" y="${base + 30}" text-anchor="middle" class="painel-grafico-data">${diaCurto(d.dia)}</text>
    </g>`;
  });
  return html`<figure class="painel-grafico" data-grafico-de-vendas>
    <svg viewBox="0 0 ${L} ${A}" role="img" aria-label="Vendas dos últimos 7 dias, em reais">
      <line x1="0" y1="${base}" x2="${L}" y2="${base}" class="painel-grafico-linha"></line>
      ${barras}
    </svg>
    <figcaption class="mudo pequeno">Em reais, pelo dia em que o pedido foi feito. Não conta pedido recusado nem cancelado.</figcaption>
  </figure>`;
}

// O próximo passo da loja, com o nome curto do botão no painel.
function proximoPasso(pedido) {
  const acoes = regras.acoesPossiveis(pedido, 'loja');
  if (acoes.includes('confirmar')) return { acao: 'confirmar', rotulo: 'Aceitar' };
  if (acoes.includes('separar')) return { acao: 'separar', rotulo: 'Marcar como separado' };
  if (acoes.includes('enviar')) return { acao: 'enviar', rotulo: 'Saiu para entrega' };
  if (acoes.includes('pronto-retirar')) return { acao: 'pronto-retirar', rotulo: 'Pronto para retirar' };
  if (acoes.includes('entregar')) return { acao: 'entregar', rotulo: 'Entregue' };
  return null;
}

/** Uma linha de pedido do painel: produtos, total, a situação e o botão do próximo passo. */
export function linhaDoPedidoNoPainel(p, valor) {
  const passo = proximoPasso(p);
  return html`<li class="painel-pedido" data-pedido-do-painel="${p.id}" data-situacao-do-pedido="${p.situacao}">
    <a class="painel-pedido-texto" href="#${rotaDoRecebido(p.id)}">
      <strong>${p.itens.length} produto(s) · ${p.entrega.tipo === 'entrega' ? 'entrega' : 'retirada'}</strong>
      <span class="mudo pequeno">${p.itens.slice(0, 2).map((l) => l.nome).join(', ')}${p.itens.length > 2 ? '…' : ''}</span>
      <span class="loja-preco">${valorInteiro(regras.totalDoPedido(p), valor)}</span>
    </a>
    <div class="painel-pedido-lado">
      ${etiquetaDaSituacao(p)}
      ${passo ? botao({ rotulo: passo.rotulo, acao: 'passo', tipo: passo.acao === 'confirmar' ? 'primario' : 'secundario', dados: { pedido: p.id, faz: passo.acao } }) : ''}
    </div>
  </li>`;
}

/** A ação do botão do próximo passo (no painel e na lista de pedidos). */
export function acaoDoPasso(ctx) {
  return async (el) => {
    const r = await servico.agir(el.dataset.pedido, el.dataset.faz, { quem: 'loja' });
    if (!r.ok) {
      aviso(TEXTO_DO_MOTIVO[r.motivo] || 'Não deu certo. Tente de novo.', { tipo: 'erro' });
      return;
    }
    aviso(`${regras.NOMES_DAS_SITUACOES[r.pedido.situacao]}.`, { tipo: 'ok' });
    ctx.atualizar();
  };
}

/** 'painel-loja': o painel do lojista. */
export async function renderPainel(ctx) {
  const loja = await lojaDoPainelSeLigado();
  if (!loja) return vazio({ icone: 'balcaoDaLoja', titulo: 'Abra o painel pelo link da loja', texto: 'O painel da loja abre pelo link que a loja recebeu.' });
  const { config, valor } = await base();
  const r = await servico.resumoDoPainel(loja.id);
  const pedidos = servico.pedidosDaLoja(loja.id);
  ctx.titulo('Painel da loja');
  const aReceber = r.repasse.liberado + r.repasse.aguardando;
  ctx.mostrar(html`<div class="pilha loja painel" data-painel-da-loja="${loja.id}">
    ${cabecaDoPainel(loja, 'painel')}
    ${recadoDaDemonstracao(config)}
    <div class="painel-cartoes" data-cartoes>
      ${cartaoGrande({ titulo: 'Pedidos novos', valor: String(r.novos), sub: r.novos ? 'esperando a loja aceitar' : 'nenhum esperando', href: `#${ROTAS.recebidos}`, tom: r.novos ? 'alerta' : '', dado: 'novos' })}
      ${cartaoGrande({ titulo: 'A separar', valor: String(r.aSeparar), sub: 'aceitos, ainda na loja', href: `#${ROTAS.recebidos}`, dado: 'a-separar' })}
      ${cartaoGrande({ titulo: 'Saindo para entrega', valor: String(r.saindo), sub: 'a caminho do cliente', href: `#${ROTAS.recebidos}`, dado: 'saindo' })}
      ${cartaoGrande({ titulo: 'Vendas da semana', valor: reais(r.vendasDaSemana), sub: `${regras.textoDeTijolos(regras.precoEmTijolos(r.vendasDaSemana, valor))} · ${r.pedidosDaSemana} pedido(s)`, href: `#${ROTAS.repasses}`, tom: 'marca', dado: 'vendas' })}
      ${cartaoGrande({ titulo: 'Repasse a receber', valor: reais(aReceber), sub: `${reais(r.repasse.liberado)} liberado · próximo repasse ${diaCurto(r.repasse.dia)}`, href: `#${ROTAS.repasses}`, tom: 'ok', dado: 'repasse' })}
    </div>
    ${secao('Vendas dos últimos 7 dias', grafico(r.dias))}
    ${secao('Mais vendidos', r.maisVendidos.length ? html`<ol class="painel-top" data-mais-vendidos>${r.maisVendidos.map((m) => html`<li><span class="painel-top-nome"><strong>${m.nome}</strong><span class="mudo pequeno">${numero(m.quantidade)} ${m.unidade}</span></span><span class="loja-preco">${reais(m.valor)}</span></li>`)}</ol>` : html`<p class="mudo">Nenhuma venda nos últimos dias.</p>`)}
    ${secao('Estoque baixo', r.estoqueBaixo.length ? html`<ul class="painel-baixo" data-estoque-baixo="${r.estoqueBaixo.length}">${r.estoqueBaixo.slice(0, 6).map((i) => html`<li data-item-baixo="${i.id}">
      <div class="painel-baixo-texto"><strong>${i.nome}</strong><span class="mudo pequeno">Tem ${numero(i.quantidade || 0)} ${i.unidade} · mínimo ${numero(Number.isFinite(i.minimo) ? i.minimo : regras.MINIMO_PADRAO)}</span></div>
      <form class="lado painel-baixo-form" data-acao="ajustar-estoque" data-item="${i.id}" novalidate>
        ${campo({ nome: 'quantidade', rotulo: `Nova quantidade de ${i.nome}`, tipo: 'number', modo: 'decimal', valor: String(i.quantidade || 0) })}
        ${botao({ rotulo: 'Ajustar', envia: true, tipo: 'secundario' })}
      </form>
    </li>`)}</ul>${r.estoqueBaixo.length > 6 ? html`<p class="mudo pequeno">E mais ${r.estoqueBaixo.length - 6} no Estoque.</p>` : ''}` : html`<p class="mudo" data-estoque-baixo="0">Nada abaixo do mínimo.</p>`)}
    ${secao('Últimos pedidos', pedidos.length ? html`<ul class="painel-pedidos" data-ultimos-pedidos>${pedidos.slice(0, 6).map((p) => linhaDoPedidoNoPainel(p, valor))}</ul>
      ${botao({ rotulo: `Ver todos os pedidos (${pedidos.length})`, href: `#${ROTAS.recebidos}`, tipo: 'texto', largo: true })}` : html`<p class="mudo">Nenhum pedido ainda.</p>`)}
    ${rodapeDoPainel(loja)}
  </div>`);
  ctx.acoes({
    passo: acaoDoPasso(ctx),
    'ajustar-estoque': (form, _e, v) => {
      const q = Number(String(v.quantidade ?? '').replace(',', '.'));
      const resp = servico.mudarItem(servico.DONO_DO_PAINEL, form.dataset.item, { quantidade: q, acabou: q === 0 });
      aviso(resp.ok ? 'Estoque ajustado.' : resp.erro, { tipo: resp.ok ? 'ok' : 'erro' });
      if (resp.ok) ctx.atualizar();
    },
  });
  return undefined;
}
