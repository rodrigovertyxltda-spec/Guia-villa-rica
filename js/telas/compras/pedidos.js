// Pedidos de material: a aba Compras (lista dos pedidos e avisos ao titular), o pedido novo (da lista da obra, por
// texto ou à mão) e o andamento de um pedido. Quem pediu vê só o andamento: sem preço, sem loja, sem alerta.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as bases from '../../bases.js';
import * as sync from '../../servicos/sync.js';
import {
  html, botao, campo, cartao, lista, nota, secao, vazio, etiqueta, confirmar, aviso, numero, data as dataNaTela, dataHora,
} from '../../ui.js';
import { somarDias } from '../../nucleo/datas.js';
import { vale } from '../../nucleo/modelo.js';
import { lerQuantidade } from '../../nucleo/dinheiro.js';
import {
  novoPedido, encaminharPedido, visaoDeQuemPediu, cancelarPedido, cotacaoSemPedidosCancelados, cotacoesSemResposta,
} from '../../nucleo/pedidos.js';
import {
  rota, lerDaObra, lerDaMesmaObra, quemAge, exigir, podeCotar, itensDeMaterial, opcoesDeItens, lojasConhecidas, lojasPadrao, etiquetaDoPedido,
  etiquetaDaCotacao, resumoDasLinhas, textoDaLinha, naoAchado, semAcesso, abasDeCompras, veListaDeCompras, emAberto,
  PENDENCIA_FISCAL,
} from './comum.js';
import { lerPedidoEscrito } from './texto.js';
import { devolverCotacoesSemResposta, numeroInicialDaCotacao } from './envio.js';
import { cartaoDaNota, notaEmDaObra, acaoCopiarNota } from './compra.js';

// ───────────────────────── aba Compras: os pedidos ─────────────────────────

function linhaDoPedido(ctx, pedido, gestor, cotacoes) {
  const visao = visaoDeQuemPediu(pedido);
  const quando = visao.urgente ? 'urgente: para hoje' : (visao.paraQuando ? `para ${dataNaTela(visao.paraQuando)}` : '');
  const selos = [etiquetaDoPedido(visao.situacao)];
  if (visao.urgente) selos.push(etiqueta('urgente', 'perigo'));
  if (gestor) {
    const cotacao = pedido.cotacao ? cotacoes.get(pedido.cotacao) : null;
    if (cotacao && cotacao.situacao === 'pronta' && !(cotacao.lojas || []).length && emAberto(pedido)) selos.push(etiqueta('sem loja', 'alerta'));
    if ((pedido.alertas || []).length && emAberto(pedido)) selos.push(etiqueta(pedido.alertas.length === 1 ? '1 alerta' : `${pedido.alertas.length} alertas`, 'alerta'));
  }
  return {
    titulo: resumoDasLinhas(visao.itens),
    sub: [pedido.quemNome ? `pedido por ${pedido.quemNome}` : '', visao.criadoEm ? dataNaTela(visao.criadoEm) : '', quando].filter(Boolean).join(' · '),
    selos,
    href: `#${rota(ctx, 'pedido', pedido.id)}`,
  };
}

async function renderCompras(ctx) {
  ctx.observar(['pedidos', 'cotacoes', 'propostas', 'compras']);
  const gestor = podeCotar(ctx);
  const pede = ctx.pode('pedirMaterial');
  // Quem tem "ver o cartão da nota" (do papel ou liberado) vê o cartão aqui, ao alcance de todo papel que abre Compras.
  const notaEm = ctx.pode('verCartaoNota') ? await notaEmDaObra(ctx.obra, ctx) : null;
  if (notaEm) ctx.acoes({ 'copiar-nota': acaoCopiarNota(notaEm) });
  const cartao = notaEm ? html`<div data-nota-em-compras>${cartaoDaNota(ctx, notaEm)}</div>` : '';
  if (!pede && !gestor && !veListaDeCompras(ctx)) {
    return html`<div class="pilha compras" data-compras-sem-lista>${vazio({
      icone: 'documento',
      titulo: 'As compras chegam pela parte fiscal',
      texto: 'Para você, as notas e as compras do mês estão na parte fiscal da obra.',
      acoes: ctx.pode('verFiscal') ? botao({ rotulo: 'Abrir a parte fiscal', href: `#${rota(ctx, 'fiscal')}`, tipo: 'secundario' }) : '',
    })}${cartao}</div>`;
  }
  if (gestor) await devolverCotacoesSemResposta(ctx.obraId);
  const d = await lerDaObra(ctx.obraId, ['pedidos', 'cotacoes', 'propostas', 'compras']);
  const cotacoes = new Map(d.cotacoes.map((c) => [c.id, c]));
  const pedidos = d.pedidos.filter(vale).sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
  const abertos = pedidos.filter(emAberto);
  const fechados = pedidos.filter((p) => p.situacao === 'comprado' || p.situacao === 'chegou');
  const cancelados = pedidos.filter((p) => p.situacao === 'cancelado');

  const avisos = [];
  if (gestor) {
    for (const c of cotacoesSemResposta(d.cotacoes, d.propostas, tempo.agora())) {
      avisos.push(html`<div class="pilha-p" data-aviso-sem-resposta="${c.id}">${nota({ tipo: 'alerta', titulo: `Cotação nº ${c.numero} sem resposta há mais de 2 horas.`, texto: 'Dá para mandar para outra loja.' })}
        ${botao({ rotulo: `Ver a cotação nº ${c.numero}`, href: `#${rota(ctx, 'cotacao', c.id)}`, tipo: 'secundario', largo: true })}</div>`);
    }
    const semLoja = d.cotacoes.filter((c) => vale(c) && c.situacao === 'pronta' && !(c.lojas || []).length);
    if (semLoja.length) {
      avisos.push(html`<div class="pilha-p" data-aviso-sem-loja>${nota({ tipo: 'alerta', titulo: 'Pedido sem loja.', texto: 'A obra não tem loja cadastrada para esse material. O pedido continua aqui até você pôr uma loja.' })}
        <div class="acoes-lado">${botao({ rotulo: 'Buscar fornecedor', href: `#${rota(ctx, 'buscar', 'loja')}`, tipo: 'secundario' })}${botao({ rotulo: 'Cadastrar loja', href: `#${rota(ctx, 'nova', 'loja')}`, tipo: 'secundario' })}</div></div>`);
    }
    const prontas = d.cotacoes.filter((c) => vale(c) && c.situacao === 'pronta' && (c.lojas || []).length);
    for (const c of prontas) {
      avisos.push(html`<div class="pilha-p" data-aviso-pronta="${c.id}">${nota({ tipo: 'info', titulo: `Cotação nº ${c.numero} pronta para enviar.`, texto: 'As mensagens para as lojas já estão escritas.' })}
        ${botao({ rotulo: `Abrir a cotação nº ${c.numero}`, href: `#${rota(ctx, 'cotacao', c.id)}`, tipo: 'secundario', largo: true })}</div>`);
    }
  }
  if (gestor) {
    // Chegou menos (ou mais) do que foi comprado: o titular fica sabendo aqui, nos 15 dias depois da chegada.
    const desde = somarDias(tempo.diaLocal(), -15);
    const diferentes = d.compras.filter((c) => vale(c) && c.recebimento && (c.recebimento.diferencas || []).length
      && tempo.diaLocal(c.recebimento.quando) >= desde);
    for (const c of diferentes) {
      avisos.push(html`<div class="pilha-p" data-aviso-diferenca="${c.id}">${nota({ tipo: 'alerta', titulo: 'Chegou diferente do comprado.', texto: textoDasDiferencas(c.recebimento.diferencas) })}
        ${botao({ rotulo: 'Ver a compra', href: `#${rota(ctx, 'compra', c.id)}`, tipo: 'secundario', largo: true })}</div>`);
    }
  }
  if (ctx.pode('verPrecos') || ctx.pode('registrarCompra')) {
    const pendentes = d.compras.filter((c) => vale(c) && PENDENCIA_FISCAL.includes(c.situacaoFiscal || 'sem-nota'));
    if (pendentes.length) {
      avisos.push(html`<div class="pilha-p" data-aviso-fiscal>${nota({ tipo: 'alerta', titulo: pendentes.length === 1 ? '1 compra com pendência fiscal.' : `${pendentes.length} compras com pendência fiscal.`, texto: 'Sem nota ou com nota em outro nome.' })}
        ${botao({ rotulo: 'Ver as compras', href: `#${rota(ctx, 'lista', 'de', 'compras')}`, tipo: 'secundario', largo: true })}</div>`);
    }
  }
  if (ctx.pode('confirmarChegada')) {
    const aChegar = d.compras.filter((c) => vale(c) && !c.recebimento && c.tipo !== 'servico');
    if (aChegar.length) {
      avisos.push(html`<div class="pilha-p" data-aviso-chegada>${nota({ tipo: 'info', titulo: aChegar.length === 1 ? '1 compra esperando a chegada.' : `${aChegar.length} compras esperando a chegada.`, texto: 'Quem recebe o material confirma com foto.' })}
        ${botao({ rotulo: 'Ver as compras', href: `#${rota(ctx, 'lista', 'de', 'compras')}`, tipo: 'secundario', largo: true })}</div>`);
    }
  }

  const botoes = [];
  if (pede) botoes.push(botao({ rotulo: 'Pedir material', href: `#${rota(ctx, 'pedir')}`, icone: 'mais' }));
  if (ctx.pode('registrarCompra')) botoes.push(botao({ rotulo: 'Comprei', href: `#${rota(ctx, 'comprei')}`, icone: 'carrinho', tipo: 'secundario' }));
  if (ctx.pode('indicarLoja') && !ctx.pode('verLoja')) botoes.push(botao({ rotulo: 'Indicar loja', href: `#${rota(ctx, 'nova', 'loja')}`, icone: 'loja', tipo: 'secundario' }));
  if (gestor) botoes.push(botao({ rotulo: 'Mensagens', href: `#${rota(ctx, 'mensagens')}`, icone: 'mensagem', tipo: 'secundario' }));

  return html`<div class="pilha compras" data-compras>
    ${abasDeCompras(ctx, 'pedidos')}
    ${botoes.length ? html`<div class="acoes-lado">${botoes}</div>` : ''}
    ${avisos}
    ${cartao}
    ${secao('Pedidos em aberto', abertos.length
    ? lista(abertos.map((p) => linhaDoPedido(ctx, p, gestor, cotacoes)))
    : html`<p class="mudo">Nenhum pedido em aberto.</p>`)}
    ${fechados.length ? secao('Comprados', lista(fechados.map((p) => linhaDoPedido(ctx, p, gestor, cotacoes)))) : ''}
    ${cancelados.length ? html`<details class="recolhe"><summary>Cancelados (${cancelados.length})</summary><div class="recolhe-corpo">${lista(cancelados.map((p) => linhaDoPedido(ctx, p, gestor, cotacoes)))}</div></details>` : ''}
  </div>`;
}

// ───────────────────────── pedido novo ─────────────────────────

// O pedido que está sendo montado, por obra (sobrevive a um redesenho da tela).
const rascunhos = new Map();

function rascunhoDe(obraId) {
  if (!rascunhos.has(obraId)) rascunhos.set(obraId, { linhas: [], paraQuando: '', urgente: false, local: '' });
  return rascunhos.get(obraId);
}

function linhasDoRascunho(r) {
  if (!r.linhas.length) return html`<p class="mudo" data-sem-linhas>Nenhum item ainda. Escolha da lista ou escreva o pedido.</p>`;
  return html`<ul class="compras-linhas" data-linhas>${r.linhas.map((l, i) => html`<li class="compras-linha">
    <span class="cresce"><strong>${textoDaLinha(l)}</strong>${l.foraDaLista ? html` ${etiqueta('fora da lista da obra', 'alerta')}` : ''}</span>
    ${botao({ rotulo: 'Tirar', acao: 'tirar-linha', tipo: 'texto', dados: { i } })}
  </li>`)}</ul>`;
}

async function renderPedir(ctx, _obra, itemId) {
  if (!ctx.pode('pedirMaterial')) return semAcesso(ctx, 'Nesta obra, o seu papel não pede material.');
  const [{ itens, etapas }, locais] = await Promise.all([
    lerDaObra(ctx.obraId, ['itens', 'etapas']),
    dados.listar('locais', { obra: ctx.obraId, ordem: 'ordem' }),
  ]);
  const material = itensDeMaterial(itens);
  const escolhido = itemId ? material.find((i) => i.id === itemId) || null : null;
  const r = rascunhoDe(ctx.obraId);

  const desenharLinhas = () => {
    const lugar = ctx.raiz.querySelector('[data-lugar-das-linhas]');
    if (lugar) lugar.innerHTML = linhasDoRascunho(r).toString();
  };
  const porLinha = (linha) => {
    const igual = r.linhas.find((l) => (l.item && l.item === linha.item) || (!l.item && !linha.item && l.descricao === linha.descricao && l.unidade === linha.unidade));
    if (igual) igual.quantidade += linha.quantidade;
    else r.linhas.push(linha);
  };

  ctx.acoes({
    'por-item': (form, evento, valores) => {
      const item = material.find((i) => i.id === valores.item);
      const quantidade = lerQuantidade(valores.quantidade);
      const erro = form.querySelector('[data-erro]');
      if (!item || quantidade === null || quantidade <= 0) {
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      porLinha({ item: item.id, codigo: item.codigo || '', descricao: item.descricao || '', unidade: item.unidade || '', quantidade, foraDaLista: false });
      form.elements.quantidade.value = '';
      form.elements.quantidade.defaultValue = '';
      desenharLinhas();
      aviso(`${textoDaLinha({ ...item, quantidade })}: no pedido.`, { tipo: 'ok' });
    },
    'por-texto': (form, evento, valores) => {
      const lido = lerPedidoEscrito(valores.texto, itens, tempo.diaLocal());
      if (!lido.linhas.length) {
        aviso('Não entendi o pedido. Escreva o número, a unidade e o nome: "10 sacos de cimento".', { tipo: 'erro' });
        return;
      }
      for (const l of lido.linhas) porLinha(l);
      const quando = ctx.raiz.querySelector('form[data-acao=fazer-pedido]');
      if (quando && lido.paraQuando && !quando.elements.paraQuando.value) quando.elements.paraQuando.value = lido.paraQuando;
      if (quando && lido.urgente) quando.elements.urgente.checked = true;
      form.elements.texto.value = '';
      form.elements.texto.defaultValue = '';
      desenharLinhas();
      const fora = lido.linhas.filter((l) => l.foraDaLista).length;
      aviso(fora ? `Entendi. ${fora === 1 ? '1 item não está' : `${fora} itens não estão`} na lista da obra.` : 'Entendi o pedido.', { tipo: fora ? 'info' : 'ok' });
      if (lido.naoEntendi.length) aviso(`Não entendi: ${lido.naoEntendi.join('; ').slice(0, 120)}`, { tipo: 'erro' });
    },
    'tirar-linha': (el) => {
      const i = Number(el.dataset.i);
      if (Number.isInteger(i) && i >= 0) r.linhas.splice(i, 1);
      desenharLinhas();
    },
    'fazer-pedido': async (form, evento, valores) => {
      if (!r.linhas.length) {
        aviso('Ponha pelo menos um item no pedido.', { tipo: 'erro' });
        return;
      }
      if (!(await exigir(ctx, 'pedirMaterial'))) return;
      const feito = await gravarPedido(ctx, r.linhas, { urgente: valores.urgente === true, paraQuando: valores.paraQuando || null, local: valores.local || null });
      rascunhos.delete(ctx.obraId);
      aviso(feito.juntou ? 'Pedido feito. Ele entrou na cotação que ainda não foi enviada.' : 'Pedido feito.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'pedido', feito.pedido.id));
    },
  });

  return html`<div class="pilha compras" data-pedir>
    ${!material.length ? nota({ tipo: 'info', texto: 'A lista de material da obra está vazia. Escreva o pedido: ele entra como item fora da lista.' }) : ''}
    ${material.length ? cartao({
    titulo: 'Da lista da obra',
    conteudo: html`<form data-acao="por-item" class="pilha-p" novalidate>
        ${campo({ tipo: 'select', nome: 'item', rotulo: 'Item', valor: escolhido ? escolhido.id : '', opcoes: [{ valor: '', rotulo: 'Escolha um item' }, ...opcoesDeItens(material, etapas, locais)] })}
        ${campo({ nome: 'quantidade', rotulo: 'Quantidade', modo: 'decimal', exemplo: '10' })}
        <p class="campo-erro" data-erro hidden>Escolha o item e a quantidade.</p>
        ${botao({ rotulo: 'Pôr no pedido', envia: true, tipo: 'secundario', largo: true })}
      </form>`,
  }) : ''}
    ${cartao({
    titulo: 'Ou escreva o pedido',
    conteudo: html`<form data-acao="por-texto" class="pilha-p" novalidate>
        ${campo({ tipo: 'textarea', nome: 'texto', rotulo: 'O que você precisa?', linhas: 2, maximo: 500, exemplo: '10 sacos de cimento para amanhã', dica: 'Número, unidade e nome. O que não estiver na lista da obra entra como item fora da lista.' })}
        ${botao({ rotulo: 'Entender e pôr no pedido', envia: true, tipo: 'secundario', largo: true })}
      </form>`,
  })}
    ${secao('Itens do pedido', html`<div data-lugar-das-linhas>${linhasDoRascunho(r)}</div>`)}
    <form data-acao="fazer-pedido" class="pilha-p" novalidate>
      ${campo({ tipo: 'date', nome: 'paraQuando', rotulo: 'Para quando', valor: r.paraQuando })}
      ${campo({ tipo: 'checkbox', nome: 'urgente', rotulo: 'Urgente: para hoje', marcado: r.urgente })}
      ${locais.length ? campo({ tipo: 'select', nome: 'local', rotulo: 'Onde vai ser usado', valor: r.local, opcoes: [{ valor: '', rotulo: 'Não sei / vários' }, ...locais.filter(vale).map((l) => ({ valor: l.id, rotulo: l.nome || 'Local' }))] }) : ''}
      ${botao({ rotulo: 'Fazer o pedido', envia: true, largo: true, icone: 'enviar' })}
    </form>
  </div>`;
}

/**
 * Grava o pedido e encaminha para a cotação (junta na cotação pronta com o mesmo item, ou abre uma nova com as lojas
 * da obra para aquele material). Tudo em uma transação.
 */
async function gravarPedido(ctx, linhas, extras) {
  const d = await lerDaObra(ctx.obraId, ['itens', 'pedidos', 'compras', 'cotacoes']);
  const quem = quemAge(ctx);
  const instante = tempo.agora();
  const pedido = novoPedido({
    obra: ctx.obraId,
    quem: quem.id,
    quemNome: quem.nome,
    itens: linhas.map(({ item, codigo, descricao, unidade, quantidade }) => ({ item, codigo, descricao, unidade, quantidade })),
    urgente: extras.urgente,
    paraQuando: extras.urgente ? tempo.diaLocal() : extras.paraQuando,
    novoId: dados.novoId,
    agora: instante,
  }, { itens: d.itens, pedidos: d.pedidos, compras: d.compras });
  if (extras.local && dados.idValido(extras.local)) pedido.local = extras.local;
  const [lojas, contextoDePreco, numeroInicial] = await Promise.all([
    lojasConhecidas(ctx.obra), bases.contextoDaObra(ctx.obra).catch(() => null), numeroInicialDaCotacao(ctx.obra),
  ]);
  const padrao = lojasPadrao(pedido.itens, lojas, ctx.obra, contextoDePreco).map((l) => l.id);
  const r = encaminharPedido(pedido, { cotacoes: d.cotacoes, lojas: padrao, novoId: dados.novoId, agora: instante, numeroInicial });
  const cotacao = r.juntou ? { ...r.cotacao, lojas: [...new Set([...(r.cotacao.lojas || []), ...padrao])] } : r.cotacao;
  await dados.gravarVarios([{ colecao: 'pedidos', doc: r.pedido }, { colecao: 'cotacoes', doc: cotacao }]);
  await sessao.registrar(ctx.obraId, 'pediu material', `pedidos/${r.pedido.id}`);
  return { pedido: r.pedido, cotacao, juntou: r.juntou };
}

// ───────────────────────── andamento do pedido ─────────────────────────

async function renderPedido(ctx, _obra, pedidoId) {
  ctx.observar(['pedidos', 'cotacoes', 'compras']);
  const pedido = await lerDaMesmaObra('pedidos', pedidoId, ctx.obraId);
  if (!pedido) return naoAchado(ctx, 'Pedido não encontrado');
  const gestor = podeCotar(ctx);
  if (!ctx.pode('pedirMaterial') && !gestor && !veListaDeCompras(ctx)) return semAcesso(ctx, 'Os pedidos de material são da equipe da obra.');
  const visao = visaoDeQuemPediu(pedido);
  const cotacao = gestor && pedido.cotacao ? await lerDaMesmaObra('cotacoes', pedido.cotacao, ctx.obraId) : null;
  const comprasDaCotacao = pedido.cotacao && ctx.pode('confirmarChegada') && (visao.situacao === 'comprado' || visao.situacao === 'chegou')
    ? (await dados.listar('compras', { obra: ctx.obraId, onde: { cotacao: pedido.cotacao } })).filter(vale)
    : [];
  const aChegar = comprasDaCotacao.filter((c) => !c.recebimento);
  // O pedido "chegou", mas veio diferente do comprado: a falta (ou a sobra) aparece no pedido.
  const chegadasDiferentes = pedido.cotacao && (visao.situacao === 'comprado' || visao.situacao === 'chegou')
    ? (await dados.listar('compras', { obra: ctx.obraId, onde: { cotacao: pedido.cotacao } }))
      .filter((c) => vale(c) && c.recebimento && (c.recebimento.diferencas || []).length)
    : [];
  // Seção 5.12: sem servidor, o pedido fica guardado só neste aparelho; com servidor, a fila de envio.
  const guardado = await sync.estado().catch(() => null);
  // Quem tem "ver o cartão da nota" vê o cartão enquanto o material não chegou: é com ele que se pede a nota no balcão.
  const notaEm = ctx.pode('verCartaoNota') && ['pedido', 'cotando', 'comprado'].includes(visao.situacao) ? await notaEmDaObra(ctx.obra, ctx) : null;
  if (notaEm) ctx.acoes({ 'copiar-nota': acaoCopiarNota(notaEm) });

  ctx.acoes({
    'cancelar-pedido': async () => {
      const sim = await confirmar({ titulo: 'Cancelar este pedido?', texto: 'Quem pediu vai ver "cancelado".', sim: 'Cancelar o pedido', nao: 'Voltar', perigo: true });
      if (!sim) return;
      if (!(await exigir(ctx, 'cancelarPedido'))) return;
      const atual = await dados.ler('pedidos', pedido.id);
      if (!emAberto(atual)) {
        aviso('Este pedido não está mais em aberto.', { tipo: 'erro' });
        return;
      }
      const instante = tempo.agora();
      const cancelado = cancelarPedido(atual, { agora: instante });
      const pares = [{ colecao: 'pedidos', doc: cancelado }];
      const daCotacao = atual.cotacao ? await dados.ler('cotacoes', atual.cotacao) : null;
      if (daCotacao && vale(daCotacao)) {
        const todos = (await dados.listar('pedidos', { obra: ctx.obraId })).map((p) => (p.id === cancelado.id ? cancelado : p));
        pares.push({ colecao: 'cotacoes', doc: cotacaoSemPedidosCancelados(daCotacao, todos, { agora: instante }) });
      }
      await dados.gravarVarios(pares);
      await sessao.registrar(ctx.obraId, 'cancelou o pedido', `pedidos/${pedido.id}`);
      aviso('Pedido cancelado.', { tipo: 'ok' });
    },
  });

  const quando = visao.urgente ? 'Urgente: para hoje' : (visao.paraQuando ? dataNaTela(visao.paraQuando) : 'A combinar');
  return html`<div class="pilha compras" data-pedido="${pedido.id}">
    ${cartao({
    titulo: resumoDasLinhas(visao.itens),
    sub: pedido.quemNome ? `Pedido por ${pedido.quemNome} em ${dataHora(visao.criadoEm)}` : `Pedido em ${dataHora(visao.criadoEm)}`,
    selos: [etiquetaDoPedido(visao.situacao), visao.urgente ? etiqueta('urgente', 'perigo') : ''],
    conteudo: html`<ul class="compras-linhas">${visao.itens.map((l) => html`<li class="compras-linha"><span>${textoDaLinha(l)}</span></li>`)}</ul>
        <p class="mudo">Para quando: <strong>${quando}</strong></p>
        <ol class="compras-andamento" data-andamento>${['pedido', 'cotando', 'comprado', 'chegou'].map((s) => html`<li data-feito="${passou(visao.situacao, s) ? 'sim' : 'nao'}">${s}</li>`)}</ol>
        ${visao.situacao === 'cancelado' ? nota({ tipo: 'perigo', texto: 'Este pedido foi cancelado.' }) : ''}
        ${guardado && guardado.texto ? html`<p class="mudo pequeno" data-guardado>${guardado.texto}</p>` : ''}`,
  })}
    ${gestor && (pedido.alertas || []).length && emAberto(pedido) ? secao('Alertas para quem compra', html`<div class="pilha-p" data-alertas>${pedido.alertas.map((a) => nota({ tipo: 'alerta', texto: a.texto }))}<p class="mudo pequeno">O alerta não segura o envio da cotação.</p></div>`) : ''}
    ${gestor && cotacao ? cartao({
    titulo: `Cotação nº ${cotacao.numero}`,
    selos: [etiquetaDaCotacao(cotacao.situacao), cotacao.situacao === 'pronta' && !(cotacao.lojas || []).length ? etiqueta('sem loja', 'alerta') : ''],
    rodape: botao({ rotulo: 'Abrir a cotação', href: `#${rota(ctx, 'cotacao', cotacao.id)}`, tipo: 'secundario', largo: true }),
  }) : ''}
    ${chegadasDiferentes.length ? html`<div class="pilha-p" data-chegou-diferente>${chegadasDiferentes.map((c) => nota({ tipo: 'alerta', titulo: 'Chegou diferente do comprado.', texto: textoDasDiferencas(c.recebimento.diferencas) }))}
      ${gestor ? chegadasDiferentes.map((c, i) => botao({ rotulo: chegadasDiferentes.length === 1 ? 'Ver a compra' : `Ver a compra (${i + 1})`, href: `#${rota(ctx, 'compra', c.id)}`, tipo: 'secundario', largo: true })) : ''}</div>` : ''}
    ${notaEm ? html`<div data-nota-em-pedido>${secao('Nota da compra', cartaoDaNota(ctx, notaEm))}</div>` : ''}
    ${aChegar.length ? secao('Chegou?', html`<div class="pilha-p">${aChegar.map((c, i) => botao({ rotulo: aChegar.length === 1 ? 'Confirmar a chegada' : `Confirmar a chegada (${i + 1})`, href: `#${rota(ctx, 'chegada', c.id)}`, largo: true, icone: 'camera' }))}</div>`) : ''}
    ${ctx.pode('cancelarPedido') && emAberto(pedido) ? botao({ rotulo: 'Cancelar o pedido', acao: 'cancelar-pedido', tipo: 'perigo', largo: true }) : ''}
  </div>`;
}

/** "Cimento: comprado 10, chegou 7; Areia: comprado 2, chegou 3." */
function textoDasDiferencas(diferencas) {
  return `${(diferencas || []).map((x) => `${x.descricao || 'item'}: comprado ${numero(Number(x.comprada) || 0)}, chegou ${numero(Number(x.chegou) || 0)}`).join('; ')}.`;
}

const ORDEM = ['pedido', 'cotando', 'comprado', 'chegou'];
function passou(atual, passo) {
  const a = ORDEM.indexOf(atual);
  return a >= 0 && ORDEM.indexOf(passo) <= a;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-compras$/, titulo: 'Compras', simulado: false, exemplo: false, render: renderCompras },
  { padrao: /^obra-([a-z0-9]+)-pedir$/, titulo: 'Pedir material', simulado: false, exemplo: false, render: renderPedir },
  { padrao: /^obra-([a-z0-9]+)-pedir-([a-z0-9]+)$/, titulo: 'Pedir material', simulado: false, exemplo: false, render: renderPedir },
  { padrao: /^obra-([a-z0-9]+)-pedido-([a-z0-9]+)$/, titulo: 'Pedido', simulado: false, exemplo: false, render: renderPedido },
];

