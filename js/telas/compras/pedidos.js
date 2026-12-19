// Pedidos de material: a aba Compras (lista dos pedidos e avisos ao titular), o pedido novo (da lista da obra, por
// texto ou à mão) e o andamento de um pedido. Quem pediu vê só o andamento: sem preço, sem loja, sem alerta.

import { figuraDoMaterial } from '../../figura-do-material.js';
import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as bases from '../../bases.js';
import * as sync from '../../servicos/sync.js';
import {
  html, cru, botao, campo, cartao, lista, nota, secao, vazio, etiqueta, confirmar, aviso, numero, data as dataNaTela, dataHora,
  escolherArquivo, acaoPrincipal,
} from '../../ui.js';
import { somarDias } from '../../nucleo/datas.js';
import { vale } from '../../nucleo/modelo.js';
import { parteLigada } from '../../instalacao.js';
import { lerQuantidade } from '../../nucleo/dinheiro.js';
import {
  novoPedido, encaminharPedido, visaoDeQuemPediu, cancelarPedido, cotacaoSemPedidosCancelados, cotacoesSemResposta,
  esperaItens, itensDoPedidoPorFoto, fotosDoPedido,
} from '../../nucleo/pedidos.js';
import { campoComVoz } from '../voz.js';
import { campoComDuvida, ladoComDuvida } from '../duvida.js';
import { linhaDePrivacidade, TEXTO_TENTAR } from '../ia-selo.js';
import {
  rota, lerDaObra, lerDaMesmaObra, quemAge, exigir, podeCotar, itensDeMaterial, opcoesDeItens, lojasConhecidas, lojasPadrao, etiquetaDoPedido,
  etiquetaDaCotacao, resumoDasLinhas, textoDaLinha, naoAchado, semAcesso, abasDeCompras, veListaDeCompras, emAberto,
  PENDENCIA_FISCAL,
} from './comum.js';
import { lerPedidoEscrito, linhasDaIA } from './texto.js';
import {
  linhasOrganizadas, listaDeUnidades, conferirLinhas, acoesDasLinhas, iaLigada, iaLeFoto, iaEntendePedido, entenderComIA,
  lerFotoComIA, LEITURA,
} from './organizado.js';
import {
  miniaturas, fotosParaTela, abrirFotoGrande, prepararFoto, acaoVerFoto, FOTOS_POR_PEDIDO, TEXTO_FOTO_NAO_ABRIU,
} from './fotos-do-pedido.js';
import { devolverCotacoesSemResposta, numeroInicialDaCotacao } from './envio.js';
import { cartaoDaNota, notaEmDaObra, acaoCopiarNota } from './compra.js';
import { religarLinha } from './texto.js';
import { obraDoDestino } from '../inicio/obra-atual.js';
import { podeAnexarCotacao } from './anexada.js';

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
  const fotos = (visao.fotos || []).length;
  if (esperaItens(pedido)) selos.push(etiqueta('pedido por foto', 'alerta'));
  else if (fotos) selos.push(etiqueta(fotos === 1 ? 'com foto' : `com ${fotos} fotos`, 'neutro'));
  return {
    titulo: esperaItens(pedido) || (pedido.porFoto && !visao.itens.length) ? 'Pedido por foto' : resumoDasLinhas(visao.itens),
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
      icone: 'notaFiscal',
      titulo: 'As compras chegam pela parte fiscal',
      texto: 'Para você, as notas e as compras do mês estão na parte fiscal da obra.',
      acoes: ctx.pode('verFiscal') ? botao({ rotulo: 'Abrir a parte fiscal', href: `#${rota(ctx, 'fiscal')}`, tipo: 'secundario' }) : botao({ rotulo: 'Voltar para a obra', href: `#obra-${ctx.obraId}`, tipo: 'secundario' }),
    })}${cartao}</div>`;
  }
  if (gestor) await devolverCotacoesSemResposta(ctx.obraId);
  const d = await lerDaObra(ctx.obraId, ['pedidos', 'cotacoes', 'propostas', 'compras']);
  const cotacoes = new Map(d.cotacoes.map((c) => [c.id, c]));
  const pedidos = d.pedidos.filter(vale).sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
  const abertos = pedidos.filter(emAberto);
  const fechados = pedidos.filter((p) => p.situacao === 'comprado' || p.situacao === 'chegou');
  const cancelados = pedidos.filter((p) => p.situacao === 'cancelado');

  // O que pede atenção vira uma lista "Para resolver": uma linha por assunto (título e uma frase), que abre a tela
  // certa. Antes eram uma caixa e um botão grande para cada um.
  const avisos = [];
  // O ícone diz o assunto (tela mais visual, 12/12/2026); sem ícone próprio, o alerta ou o "i" de sempre.
  const alerta = (dados, titulo, sub, href, icone = 'alerta') => avisos.push({ titulo, sub, href, icone, dados });
  const info = (dados, titulo, sub, href, icone = 'info') => avisos.push({ titulo, sub, href, icone, dados });
  if (gestor) {
    for (const c of cotacoesSemResposta(d.cotacoes, d.propostas, tempo.agora())) {
      alerta({ 'aviso-sem-resposta': c.id }, `Cotação nº ${c.numero} sem resposta há mais de 2 horas.`, 'Dá para mandar para outra loja.', `#${rota(ctx, 'cotacao', c.id)}`);
    }
    for (const p of pedidos.filter(esperaItens)) {
      alerta({ 'aviso-por-foto': p.id }, 'Pedido por foto esperando os itens.', `${p.quemNome ? `${p.quemNome} mandou` : 'Chegou'} a foto da lista. Monte os itens para a cotação.`, `#${rota(ctx, 'pedido', p.id)}`);
    }
    const semLoja = d.cotacoes.filter((c) => vale(c) && c.situacao === 'pronta' && !(c.lojas || []).length);
    if (semLoja.length) {
      alerta({ 'aviso-sem-loja': '' }, 'Pedido sem loja.', 'Busque um fornecedor ou cadastre uma loja para esse material.', `#${rota(ctx, 'buscar', 'loja')}`);
    }
    const prontas = d.cotacoes.filter((c) => vale(c) && c.situacao === 'pronta' && (c.lojas || []).length);
    for (const c of prontas) {
      info({ 'aviso-pronta': c.id }, `Cotação nº ${c.numero} pronta para enviar.`, 'As mensagens já estão escritas.', `#${rota(ctx, 'cotacao', c.id)}`, 'enviar');
    }
  }
  if (gestor) {
    // Chegou menos (ou mais) do que foi comprado: o titular fica sabendo aqui, nos 15 dias depois da chegada.
    const desde = somarDias(tempo.diaLocal(), -15);
    const diferentes = d.compras.filter((c) => vale(c) && c.recebimento && (c.recebimento.diferencas || []).length
      && tempo.diaLocal(c.recebimento.quando) >= desde);
    for (const c of diferentes) {
      alerta({ 'aviso-diferenca': c.id }, 'Chegou diferente do comprado.', textoDasDiferencas(c.recebimento.diferencas), `#${rota(ctx, 'compra', c.id)}`);
    }
  }
  // A compra sem nota não fica no alto como "pendência fiscal" (revisão 3, achado 10): vai para baixo dos pedidos, como
  // "Pedir a nota desta compra", uma linha por compra (até 3), que abre a compra.
  const semNota = (ctx.pode('verPrecos') || ctx.pode('registrarCompra'))
    ? d.compras.filter((c) => vale(c) && PENDENCIA_FISCAL.includes(c.situacaoFiscal || 'sem-nota'))
      .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))
    : [];
  const linhasDaNota = semNota.slice(0, 3).map((c) => ({
    titulo: 'Pedir a nota desta compra',
    sub: [ctx.pode('verLoja') ? c.lojaNome : '', c.data ? dataNaTela(c.data) : '', (c.situacaoFiscal || 'sem-nota') === 'sem-nota' ? 'sem nota' : 'nota em outro nome'].filter(Boolean).join(' · '),
    href: `#${rota(ctx, 'compra', c.id)}`,
    icone: 'notaFiscal',
    dados: { 'pedir-nota': c.id },
  }));
  if (semNota.length > 3) linhasDaNota.push({ titulo: `Ver as ${semNota.length} compras sem nota`, href: `#${rota(ctx, 'lista', 'de', 'compras')}`, icone: 'lista', dados: { 'aviso-fiscal': '' } });
  if (ctx.pode('confirmarChegada')) {
    const aChegar = d.compras.filter((c) => vale(c) && !c.recebimento && c.tipo !== 'servico');
    if (aChegar.length) {
      info({ 'aviso-chegada': '' }, aChegar.length === 1 ? '1 compra esperando a chegada.' : `${aChegar.length} compras esperando a chegada.`, 'Quem recebe confirma com foto.', `#${rota(ctx, 'lista', 'de', 'compras')}`, 'caminhao');
    }
  }

  // Um botão principal ("Pedir material", embaixo, no lugar de sempre); "Comprei", "Indicar loja" e "Mensagens" ficam
  // como botões menores no alto.
  const botoes = [];
  if (ctx.pode('registrarCompra')) botoes.push(botao({ rotulo: 'Comprei', href: `#${rota(ctx, 'comprei')}`, icone: 'caminhao', tipo: 'secundario' }));
  if (ctx.pode('indicarLoja') && !ctx.pode('verLoja')) botoes.push(botao({ rotulo: 'Indicar loja', href: `#${rota(ctx, 'nova', 'loja')}`, icone: 'loja', tipo: 'secundario' }));
  if (gestor) botoes.push(botao({ rotulo: 'Mensagens', href: `#${rota(ctx, 'mensagens')}`, icone: 'mensagem', tipo: 'secundario' }));
  if (podeAnexarCotacao(ctx)) botoes.push(botao({ rotulo: 'Cotação do fornecedor', href: `#${rota(ctx, 'anexar', 'cotacao')}`, icone: 'notaComClipe', tipo: 'secundario', dados: { 'entrada-cotacao-anexada': 'compras' } }));

  return html`<div class="pilha compras" data-compras>
    ${abasDeCompras(ctx, 'pedidos')}
    ${botoes.length ? html`<div class="acoes-lado">${botoes}</div>` : ''}
    ${avisos.length ? html`<div data-para-resolver="${avisos.length}">${secao('Para resolver', lista(avisos), undefined, 'bandeira')}</div>` : ''}
    ${secao('Pedidos em aberto', abertos.length
    ? lista(abertos.map((p) => linhaDoPedido(ctx, p, gestor, cotacoes)))
    : vazio({ icone: 'sacoDeCimento', titulo: 'Nenhum pedido em aberto', texto: pede ? 'Fale ou escreva o pedido: o app organiza.' : 'Quando alguém pedir material, o pedido aparece aqui.', pequeno: true, acoes: botao({ rotulo: 'Ver a lista de material', href: `#obra-${ctx.obraId}-lista`, tipo: 'secundario', icone: 'caderneta' }) }), ladoComDuvida('', 'compras', { rotulo: 'compras e cotação' }), 'sacoDeCimento')}
    ${linhasDaNota.length ? html`<div data-notas-a-pedir="${semNota.length}">${secao('Notas das compras', lista(linhasDaNota), undefined, 'notaFiscal')}</div>` : ''}
    ${cartao}
    ${fechados.length ? secao('Comprados', lista(fechados.map((p) => linhaDoPedido(ctx, p, gestor, cotacoes))), undefined, 'caixaDePapelao') : ''}
    ${cancelados.length ? html`<details class="recolhe"><summary>Cancelados (${cancelados.length})</summary><div class="recolhe-corpo">${lista(cancelados.map((p) => linhaDoPedido(ctx, p, gestor, cotacoes)))}</div></details>` : ''}
  </div>
  ${pede ? acaoPrincipal(botao({ rotulo: 'Pedir material', href: `#${rota(ctx, 'pedir')}`, icone: 'mais', largo: true })) : ''}`;
}

// ───────────────────────── pedido novo ─────────────────────────

// O pedido que está sendo montado, por obra (sobrevive a um redesenho da tela). Nada vai para o banco antes do
// "Mandar pedido": as fotos ficam aqui, na memória, até lá.
const rascunhos = new Map();

function rascunhoDe(obraId) {
  if (!rascunhos.has(obraId)) rascunhos.set(obraId, { linhas: [], paraQuando: '', urgente: false, local: '', fotos: [], leitura: '', texto: '' });
  return rascunhos.get(obraId);
}

/**
 * Põe no pedido em montagem da obra o que veio da barra de baixo da tela inicial (decisão do dono, 06/12/2026): as
 * linhas já entendidas (pelas regras ou pela IA), o dia, a urgência, a foto da lista ou o texto para o campo.
 * Nada vai para o banco: a pessoa confere na tela do pedido e toca "Mandar pedido".
 * @param {string} obraId
 * @param {{linhas?: object[], paraQuando?: string|null, urgente?: boolean, leitura?: string, fotos?: Blob[], texto?: string}} o
 */
export async function prepararPedido(obraId, o = {}) {
  const r = rascunhoDe(obraId);
  for (const l of Array.isArray(o.linhas) ? o.linhas : []) porLinhaNo(r.linhas, l);
  // Vindo da barra com as linhas já entendidas, a tela abre no "Pedido organizado" (revisão de uso, rodada 2, item 9).
  if (Array.isArray(o.linhas) && o.linhas.length) r.abrirNoOrganizado = true;
  if (typeof o.paraQuando === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.paraQuando)) r.paraQuando = o.paraQuando;
  if (o.urgente === true) r.urgente = true;
  if (typeof o.leitura === 'string' && o.leitura) r.leitura = o.leitura;
  if (typeof o.texto === 'string') r.texto = o.texto.slice(0, 500);
  for (const arquivo of Array.isArray(o.fotos) ? o.fotos : []) {
    if (r.fotos.length >= FOTOS_POR_PEDIDO) break;
    const pronta = await prepararFoto(arquivo);
    if (!pronta || pronta.naoAbriu) continue;
    contadorDeFotos += 1;
    r.fotos.push({ chave: `f${contadorDeFotos}`, blob: pronta.blob, nome: pronta.nome, endereco: URL.createObjectURL(pronta.blob) });
  }
}

/** Leva o pedido em montagem de uma obra para outra (a pessoa trocou a obra): as linhas são religadas à lista nova. */
async function moverPedido(deObra, paraObra) {
  const de = rascunhos.get(deObra);
  if (!de) return;
  const { itens } = await lerDaObra(paraObra, ['itens']);
  rascunhos.delete(deObra);
  const para = rascunhoDe(paraObra);
  for (const l of de.linhas) porLinhaNo(para.linhas, religarLinha(l, itens));
  para.fotos.push(...de.fotos.slice(0, Math.max(0, FOTOS_POR_PEDIDO - para.fotos.length)));
  if (!para.paraQuando) para.paraQuando = de.paraQuando;
  para.urgente = para.urgente || de.urgente;
  if (!para.texto) para.texto = de.texto;
  para.leitura = de.leitura || para.leitura;
}

function soltarFotos(r) {
  for (const f of r.fotos || []) {
    try {
      URL.revokeObjectURL(f.endereco);
    } catch { /* já solto */ }
  }
  r.fotos = [];
}

let contadorDeFotos = 0;

// Junta a linha nova no rascunho: a mesma linha (mesmo item da lista, ou o mesmo nome e unidade) soma a quantidade.
function porLinhaNo(lista, linha) {
  const igual = lista.find((l) => (l.item && l.item === linha.item) || (!l.item && !linha.item && l.descricao === linha.descricao && l.unidade === linha.unidade));
  if (igual && typeof igual.quantidade === 'number') igual.quantidade += linha.quantidade;
  else lista.push({ ...linha });
}

// O contrário de porLinhaNo: tira a quantidade que entrou (e a linha, quando não sobra nada).
function tirarLinhaDe(lista, linha) {
  const i = lista.findIndex((l) => (l.item && l.item === linha.item) || (!l.item && !linha.item && l.descricao === linha.descricao && l.unidade === linha.unidade));
  if (i < 0) return;
  const igual = lista[i];
  if (typeof igual.quantidade === 'number' && typeof linha.quantidade === 'number' && igual.quantidade - linha.quantidade > 1e-9) igual.quantidade -= linha.quantidade;
  else lista.splice(i, 1);
}

// As fotos do rascunho (ainda não gravadas): miniatura, "Tirar" e, com a IA ligada, "Ler a foto".
function fotosDoRascunho(r, comLeitura) {
  const fotos = r.fotos.map((f) => ({ id: f.chave, endereco: f.endereco }));
  if (!fotos.length) return html`<p class="mudo pequeno" data-sem-fotos>Nenhuma foto.</p>`;
  return html`${miniaturas(fotos, {
    extras: (f) => html`<div class="compras-foto-acoes">
      ${comLeitura ? botao({ rotulo: 'Ler a foto', acao: 'ler-foto', dados: { foto: f.id }, tipo: 'secundario' }) : ''}
      ${botao({ rotulo: 'Tirar', acao: 'tirar-foto', dados: { foto: f.id }, tipo: 'texto' })}
    </div>`,
  })}<p class="mudo pequeno" data-conta-fotos>${`${r.fotos.length} de ${FOTOS_POR_PEDIDO} fotos.`}</p>`;
}

// Os nomes das pessoas da obra (equipe e quem foi chamado para a obra, inclusive quem saiu). Servem só para tirar
// esses nomes do texto que vai para a IA; não aparecem na tela.
export async function nomesDasPessoasDaObra(obraId) {
  try {
    const [equipe, membros] = await Promise.all([
      dados.listar('equipe', { obra: obraId, removidos: true }),
      dados.listar('membros', { obra: obraId, removidos: true }),
    ]);
    return [...equipe, ...membros].map((p) => p && p.nome).filter((nome) => typeof nome === 'string' && nome.trim());
  } catch {
    return [];
  }
}

// Os nomes das pessoas de todas as obras da conta (equipe e quem foi chamado, inclusive quem saiu): para a frase da
// obra, que ainda não tem obra (tela Obras) ou que fala de outra (barra do início). Só para tirar do texto da IA.
export async function nomesDasPessoasDaConta() {
  try {
    const [equipe, membros] = await Promise.all([
      dados.listar('equipe', { removidos: true }),
      dados.listar('membros', { removidos: true }),
    ]);
    return [...new Set([...equipe, ...membros].map((p) => p && p.nome).filter((nome) => typeof nome === 'string' && nome.trim()))];
  } catch {
    return [];
  }
}

/**
 * Peças comuns do pedido organizado (o pedido novo e a montagem do pedido por foto): ler o texto falado ou escrito
 * (IA primeiro, quando ligada; depois as regras do app), escolher da lista, ler a foto pela IA e as ações das linhas.
 * @param {object} ctx
 * @param {{r: object, itens: object[], material: object[], iaLigada: boolean, depoisDeLer?: (lido: object) => void}} o
 */
function acoesDoOrganizado(ctx, o) {
  const { r, itens, material } = o;
  const desenharLinhas = () => {
    const lugar = ctx.raiz.querySelector('[data-lugar-das-linhas]');
    if (lugar) lugar.innerHTML = linhasOrganizadas(r.linhas).toString();
  };
  const mostrarLeitura = (texto) => {
    r.leitura = texto;
    const el = ctx.raiz.querySelector('[data-leitura]');
    if (!el) return;
    el.textContent = texto;
    el.hidden = !texto;
  };
  const porNoPedido = (linhas) => {
    conferirLinhas(ctx.raiz, r.linhas, itens);
    for (const l of linhas) porLinhaNo(r.linhas, l);
    desenharLinhas();
  };
  // A IA falhou de um jeito passageiro: "Tentar de novo" (o mesmo texto de ia-selo.js avisoDaIA). As linhas que as
  // regras puseram ficam guardadas para sair se a pessoa tentar de novo.
  // O aviso em si já está na linha da leitura; aqui fica só o botão.
  let lidoSemIA = null;
  let tentandoDeNovo = false;
  const mostrarFalhaDaIA = (resposta) => {
    const lugar = ctx.raiz.querySelector('[data-ia-falha-pedido]');
    if (lugar) lugar.innerHTML = resposta ? botao({ rotulo: TEXTO_TENTAR, acao: 'tentar-ia-pedido', tipo: 'secundario' }).toString() : '';
  };
  return {
    desenharLinhas,
    mostrarLeitura,
    acoes: {
      ...acoesDasLinhas({ linhas: () => r.linhas, itens, desenhar: desenharLinhas, raiz: () => ctx.raiz }),
      'por-item': (form, evento, valores) => {
        const item = material.find((i) => i.id === valores.item);
        const quantidade = lerQuantidade(valores.quantidade);
        const erro = form.querySelector('[data-erro]');
        if (!item || quantidade === null || quantidade <= 0) {
          erro.hidden = false;
          return;
        }
        erro.hidden = true;
        porNoPedido([{ item: item.id, codigo: item.codigo || '', descricao: item.descricao || '', unidade: item.unidade || '', quantidade, foraDaLista: false }]);
        form.elements.quantidade.value = '';
        form.elements.quantidade.defaultValue = '';
        aviso(`${textoDaLinha({ ...item, quantidade })}: no pedido.`, { tipo: 'ok' });
      },
      'tentar-ia-pedido': () => {
        const form = ctx.raiz.querySelector('form[data-acao=por-texto]');
        mostrarFalhaDaIA(null);
        if (!form || typeof form.requestSubmit !== 'function') return;
        tentandoDeNovo = true;
        form.requestSubmit();
      },
      'por-texto': async (form, evento, valores) => {
        const texto = String(valores.texto || '').trim();
        if (!texto) {
          aviso('Fale ou escreva o pedido: "10 sacos de cimento para amanhã".', { tipo: 'erro' });
          return;
        }
        // Os itens vêm da IA quando ela está ligada e consegue; o dia e a urgência, das regras do app (o que a IA
        // entendeu de dia e urgência, já conferido, só entra quando as regras não acharam nada). Tudo aparece na tela
        // para a pessoa conferir antes de "Mandar pedido".
        const catalogo = await bases.materiaisOuNada();
        const lido = lerPedidoEscrito(texto, itens, tempo.diaLocal(), catalogo);
        let linhas = lido.linhas;
        let leitura = LEITURA.regras;
        let pelaIA = false;
        let falhaDaIA = null;
        if (tentandoDeNovo && lidoSemIA) {
          // "Tentar de novo": sai do pedido o que as regras puseram da última vez, para não dobrar.
          for (const l of lidoSemIA) tirarLinhaDe(r.linhas, l);
          desenharLinhas();
        }
        tentandoDeNovo = false;
        lidoSemIA = null;
        mostrarFalhaDaIA(null);
        if (o.iaLigada && iaEntendePedido()) {
          const pessoas = await nomesDasPessoasDaObra(ctx.obraId);
          mostrarLeitura(LEITURA.pensando);
          const resposta = await entenderComIA(texto, itens, pessoas, { lugar: ctx.raiz.querySelector('[data-ia-pensando-pedido]'), catalogo });
          if (resposta.ok) {
            linhas = linhasDaIA(resposta.linhas, itens, catalogo).map((l) => ({ ...l, iaSimulada: resposta.simulado }));
            // O aviso da conferência (linhas cortadas ou descartadas) aparece junto da leitura.
            leitura = resposta.aviso ? `${LEITURA.ia} ${resposta.aviso}` : LEITURA.ia;
            pelaIA = true;
            if (!lido.paraQuando && resposta.dia) lido.paraQuando = resposta.dia;
            if (resposta.urgente) lido.urgente = true;
          } else if (resposta.tentarDepois) {
            // Falha passageira: as regras leem agora; o texto fica no campo e "Tentar de novo" pergunta à IA outra vez.
            leitura = `${resposta.aviso} ${LEITURA.regras}`;
            falhaDaIA = resposta;
          } else {
            // Parou ("Parar"): sem aviso; as regras leem.
            leitura = resposta.cancelado ? LEITURA.regras : `${resposta.aviso} ${LEITURA.regras}`;
          }
        }
        mostrarLeitura(leitura);
        mostrarFalhaDaIA(falhaDaIA);
        if (!linhas.length) {
          aviso('Não entendi o pedido. Fale ou escreva o número, a unidade e o nome: "10 sacos de cimento".', { tipo: 'erro' });
          return;
        }
        porNoPedido(linhas);
        if (o.depoisDeLer) o.depoisDeLer(lido);
        if (falhaDaIA) lidoSemIA = linhas.map((l) => ({ ...l }));
        else {
          form.elements.texto.value = '';
          form.elements.texto.defaultValue = '';
        }
        const fora = linhas.filter((l) => l.foraDaLista).length;
        let frase = pelaIA ? 'A IA leu o pedido. Confira cada linha.' : 'Entendi o pedido.';
        if (fora) frase = `${pelaIA ? 'A IA leu o pedido.' : 'Entendi.'} ${fora === 1 ? '1 item não está' : `${fora} itens não estão`} na lista da obra.`;
        aviso(frase, { tipo: fora || pelaIA ? 'info' : 'ok' });
        if (!pelaIA && lido.naoEntendi.length) aviso(`Não entendi: ${lido.naoEntendi.join('; ').slice(0, 120)}`, { tipo: 'erro' });
      },
    },
    porNoPedido,
  };
}

async function renderPedir(ctx, _obra, itemId) {
  if (!ctx.pode('pedirMaterial')) return semAcesso(ctx, 'Nesta obra, o seu papel não pede material.');
  const [{ itens, etapas }, locais, comIA] = await Promise.all([
    lerDaObra(ctx.obraId, ['itens', 'etapas']),
    dados.listar('locais', { obra: ctx.obraId, ordem: 'ordem' }),
    iaLigada(),
  ]);
  const material = itensDeMaterial(itens);
  const escolhido = itemId ? material.find((i) => i.id === itemId) || null : null;
  const r = rascunhoDe(ctx.obraId);
  const leFoto = comIA && iaLeFoto();
  // O texto que veio da barra sem ser entendido entra no campo uma vez (a pessoa ajusta e toca "Entender").
  const textoDaBarra = r.texto || '';
  r.texto = '';
  // "Procurar na lista" (revisão de uso, rodada 2, item 23): a lista da obra tem centenas de itens; o que a pessoa
  // escreve deixa no menu só os que combinam (e escolhe sozinho quando sobra um).
  const ligarProcura = (vezes) => {
    const caixa = ctx.raiz && ctx.raiz.isConnected ? ctx.raiz.querySelector('[data-procurar-na-lista] input') : null;
    if (!caixa) {
      if (vezes > 0) setTimeout(() => ligarProcura(vezes - 1), 50);
      return;
    }
    const menu = caixa.form && caixa.form.querySelector('select[name="item"]');
    if (!menu) return;
    const todas = [...menu.options].map((o) => ({ valor: o.value, rotulo: o.textContent }));
    const simples = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    caixa.addEventListener('input', () => {
      const palavras = simples(caixa.value).split(/\s+/).filter(Boolean);
      const atual = menu.value;
      const ficam = todas.filter((o) => !o.valor || palavras.every((p) => simples(o.rotulo).includes(p)));
      menu.replaceChildren(...ficam.map((o) => new Option(o.valor ? o.rotulo : (ficam.length > 1 ? `Escolha um item (${ficam.length - 1})` : 'Nenhum item com esse nome'), o.valor)));
      menu.value = ficam.some((o) => o.valor === atual) ? atual : (ficam.length === 2 ? ficam[1].valor : '');
    });
  };
  if (material.length > 12) setTimeout(() => ligarProcura(40), 0);
  if (r.abrirNoOrganizado) {
    r.abrirNoOrganizado = false;
    // A tela entra na página depois deste render: espera ela estar lá e rola até o pedido montado.
    const rolar = (vezes) => {
      const alvo = ctx.raiz && ctx.raiz.isConnected ? ctx.raiz.querySelector('[data-pedido-organizado]') : null;
      if (alvo) alvo.scrollIntoView({ block: 'start' });
      else if (vezes > 0) setTimeout(() => rolar(vezes - 1), 50);
    };
    setTimeout(() => rolar(40), 0);
  }
  // "Obra: <nome>" com "Trocar": o pedido nunca vai sem o nome da obra à vista (decisão do dono, 06/12/2026).
  const destino = await obraDoDestino(ctx, 'pedir', moverPedido);

  const desenharFotos = () => {
    const lugar = ctx.raiz.querySelector('[data-lugar-das-fotos]');
    if (lugar) lugar.innerHTML = fotosDoRascunho(r, leFoto).toString();
  };
  const formDoPedido = () => ctx.raiz.querySelector('form[data-acao=fazer-pedido]');
  const organizado = acoesDoOrganizado(ctx, {
    r,
    itens,
    material,
    iaLigada: comIA,
    depoisDeLer: (lido) => {
      const quando = formDoPedido();
      if (quando && lido.paraQuando && !quando.elements.paraQuando.value) quando.elements.paraQuando.value = lido.paraQuando;
      if (quando && lido.urgente) quando.elements.urgente.checked = true;
    },
  });

  ctx.acoes({
    ...organizado.acoes,
    ...destino.acoes,
    'anexar-foto': async () => {
      const cabem = FOTOS_POR_PEDIDO - r.fotos.length;
      if (cabem <= 0) {
        aviso(`Até ${FOTOS_POR_PEDIDO} fotos por pedido.`, { tipo: 'erro' });
        return;
      }
      const escolha = await escolherArquivo({ aceita: 'image/*', camera: true, varios: true });
      const arquivos = Array.isArray(escolha) ? escolha : (escolha ? [escolha] : []);
      if (!arquivos.length) return;
      if (arquivos.length > cabem) aviso(`Até ${FOTOS_POR_PEDIDO} fotos por pedido: ${cabem === 1 ? 'entrou 1' : `entraram ${cabem}`}.`, { tipo: 'info' });
      let entraram = 0;
      let naoAbriram = 0;
      let naoSaoFoto = 0;
      for (const arquivo of arquivos.slice(0, cabem)) {
        const pronta = await prepararFoto(arquivo);
        if (!pronta) naoSaoFoto += 1;
        else if (pronta.naoAbriu) naoAbriram += 1;
        if (!pronta || pronta.naoAbriu) continue;
        contadorDeFotos += 1;
        r.fotos.push({ chave: `f${contadorDeFotos}`, blob: pronta.blob, nome: pronta.nome, endereco: URL.createObjectURL(pronta.blob) });
        entraram += 1;
      }
      if (!entraram) {
        aviso(naoAbriram ? TEXTO_FOTO_NAO_ABRIU : 'Escolha uma foto (imagem).', { tipo: 'erro' });
        return;
      }
      desenharFotos();
      const fora = naoAbriram + naoSaoFoto;
      const anexadas = entraram === 1 ? 'Foto anexada ao pedido.' : `${entraram} fotos anexadas ao pedido.`;
      // Arquivo que ficou de fora (não é foto, ou não abriu): a pessoa fica sabendo quantos.
      aviso(fora ? `${anexadas} ${fora === 1 ? '1 arquivo ficou de fora' : `${fora} arquivos ficaram de fora`} (não é foto ou não abriu).` : anexadas, { tipo: fora ? 'info' : 'ok' });
    },
    'tirar-foto': (el) => {
      const i = r.fotos.findIndex((f) => f.chave === el.dataset.foto);
      if (i < 0) return;
      const [foto] = r.fotos.splice(i, 1);
      try {
        URL.revokeObjectURL(foto.endereco);
      } catch { /* já solto */ }
      desenharFotos();
    },
    'ver-foto': (el) => {
      const f = r.fotos.find((x) => x.chave === el.dataset.foto);
      if (f) abrirFotoGrande(f.endereco);
    },
    'ler-foto': async (el) => {
      const f = r.fotos.find((x) => x.chave === el.dataset.foto);
      if (!f || !leFoto) return;
      organizado.mostrarLeitura(LEITURA.pensando);
      // A leitura por IA gasta Tijolos do app só quando a IA respondeu (permissoes.lerComIA, ação 'leituraIA').
      const catalogo = await bases.materiaisOuNada();
      const resposta = await lerFotoComIA(f.blob, itens, { obra: ctx.obraId }, { lugar: ctx.raiz.querySelector('[data-ia-pensando-pedido]'), catalogo });
      if (!resposta.ok) {
        organizado.mostrarLeitura('');
        if (!resposta.avisado && !resposta.cancelado) aviso(resposta.aviso || 'A IA não conseguiu ler a foto.', { tipo: 'erro' });
        return;
      }
      organizado.porNoPedido(linhasDaIA(resposta.linhas, itens, catalogo).map((l) => ({ ...l, iaSimulada: resposta.simulado })));
      organizado.mostrarLeitura(resposta.aviso ? `${LEITURA.ia} ${resposta.aviso}` : LEITURA.ia);
      aviso('A IA leu a foto. Confira cada linha.', { tipo: 'info' });
    },
    'fazer-pedido': async (form, evento, valores) => {
      const conferido = conferirLinhas(ctx.raiz, r.linhas, itens);
      if (!conferido.ok) {
        organizado.desenharLinhas();
        aviso(conferido.erro, { tipo: 'erro' });
        return;
      }
      if (!r.linhas.length && !r.fotos.length) {
        aviso('Ponha pelo menos um item no pedido, ou anexe a foto da lista.', { tipo: 'erro' });
        return;
      }
      if (!(await exigir(ctx, 'pedirMaterial'))) return;
      // As fotos vão para o depósito de arquivos só agora, junto com o pedido. Se o pedido não grava, elas saem.
      const ids = [];
      let feito;
      try {
        for (const f of r.fotos) ids.push(await dados.gravarArquivo(f.blob, { nome: f.nome }));
        feito = await gravarPedido(ctx, r.linhas, { urgente: valores.urgente === true, paraQuando: valores.paraQuando || null, local: valores.local || null, fotos: ids });
      } catch (erro) {
        await Promise.all(ids.map((id) => dados.apagarArquivo(id).catch(() => null)));
        throw erro;
      }
      soltarFotos(r);
      rascunhos.delete(ctx.obraId);
      let frase = 'Pedido feito.';
      if (feito.porFoto) frase = 'Pedido por foto feito. Quem compra monta os itens a partir da foto.';
      else if (feito.juntou) frase = 'Pedido feito. Ele entrou na cotação que ainda não foi enviada.';
      aviso(frase, { tipo: 'ok' });
      ctx.ir(rota(ctx, 'pedido', feito.pedido.id));
    },
  });

  return html`<div class="pilha compras" data-pedir>
    ${destino.linha}
    ${!material.length ? nota({ tipo: 'info', texto: 'A lista de material da obra está vazia. Fale ou escreva o pedido: ele entra como item fora da lista.' }) : ''}
    ${cartao({
    titulo: 'Fale ou escreva o pedido',
    icone: 'balao',
    conteudo: html`<form data-acao="por-texto" class="pilha-p" novalidate>
        ${campoComDuvida(campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: 'O que você precisa?', linhas: 2, maximo: 500, valor: textoDaBarra, exemplo: '10 sacos de cimento para amanhã', dica: 'Quantidade, unidade e nome. O que não estiver na lista da obra entra como item fora da lista.' }), 'compras', { rotulo: 'pedir material' })}
        ${botao({ rotulo: 'Entender e pôr no pedido', envia: true, tipo: 'secundario', largo: true })}
        <p class="mudo pequeno" data-leitura role="status"${r.leitura ? '' : cru(' hidden')}>${r.leitura}</p>
        <div data-ia-pensando-pedido></div>
        <div data-ia-falha-pedido></div>
        ${comIA ? linhaDePrivacidade() : ''}
      </form>`,
  })}
    ${material.length ? cartao({
    titulo: 'Da lista da obra',
    icone: 'caderneta',
    conteudo: html`<form data-acao="por-item" class="pilha-p" novalidate>
        ${material.length > 12 ? html`<div data-procurar-na-lista>${campo({ nome: 'procurar-item', rotulo: 'Procurar na lista', exemplo: 'cimento, areia, tijolo…', completar: 'off' })}</div>` : ''}
        ${campo({ tipo: 'select', nome: 'item', rotulo: 'Item', valor: escolhido ? escolhido.id : '', opcoes: [{ valor: '', rotulo: 'Escolha um item' }, ...opcoesDeItens(material, etapas, locais)] })}
        ${campo({ nome: 'quantidade', rotulo: 'Quantidade', modo: 'decimal', exemplo: '10' })}
        <p class="campo-erro" data-erro hidden>Escolha o item e a quantidade.</p>
        ${botao({ rotulo: 'Pôr no pedido', envia: true, tipo: 'secundario', largo: true })}
      </form>`,
  }) : ''}
    ${cartao({
    titulo: 'Foto da lista ou do material',
    icone: 'camera',
    conteudo: html`<div class="pilha-p" data-fotos-do-pedido>
        <div data-lugar-das-fotos>${fotosDoRascunho(r, leFoto)}</div>
        ${botao({ rotulo: 'Anexar foto da lista ou do material', acao: 'anexar-foto', icone: 'camera', tipo: 'secundario', largo: true })}
        <p class="explica">${`Até ${FOTOS_POR_PEDIDO} fotos. Só com a foto, quem compra monta os itens.`}</p>
      </div>`,
  })}
    <div data-pedido-organizado>${secao('Pedido organizado', html`<div class="pilha-p">
      <div data-lugar-das-linhas>${linhasOrganizadas(r.linhas)}</div>
      ${listaDeUnidades()}
      ${botao({ rotulo: 'Adicionar item', acao: 'adicionar-item', icone: 'mais', tipo: 'texto' })}
    </div>`, undefined, 'caderneta')}</div>
    <form data-acao="fazer-pedido" class="pilha-p" novalidate>
      ${campo({ tipo: 'date', nome: 'paraQuando', rotulo: 'Para quando', valor: r.paraQuando })}
      ${campo({ tipo: 'checkbox', nome: 'urgente', rotulo: 'Urgente: para hoje', marcado: r.urgente })}
      ${locais.length ? campo({ tipo: 'select', nome: 'local', rotulo: 'Onde vai ser usado', valor: r.local, opcoes: [{ valor: '', rotulo: 'Não sei / vários' }, ...locais.filter(vale).map((l) => ({ valor: l.id, rotulo: l.nome || 'Local' }))] }) : ''}
      ${botao({ rotulo: 'Mandar pedido', envia: true, largo: true, icone: 'enviar' })}
    </form>
    ${parteLigada('loja') ? html`<div class="pilha-p" data-pedir-na-loja-perto>
      <p class="mudo pequeno">Prefere pedir direto a uma loja do bairro? Monte o carrinho e peça o orçamento no WhatsApp dela.</p>
      ${botao({ rotulo: 'Pedir numa loja perto', href: '#loja', icone: 'loja', tipo: 'secundario', largo: true })}
    </div>` : ''}
  </div>`;
}

/**
 * Grava o pedido e encaminha para a cotação (junta na cotação pronta com o mesmo item, ou abre uma nova com as lojas
 * da obra para aquele material). Tudo em uma transação. Pedido só com foto (sem itens) fica esperando quem compra
 * montar os itens: não vai para cotação ainda.
 */
async function gravarPedido(ctx, linhas, extras) {
  const d = await lerDaObra(ctx.obraId, ['itens', 'pedidos', 'compras', 'cotacoes']);
  const quem = quemAge(ctx);
  const instante = tempo.agora();
  const pedido = novoPedido({
    obra: ctx.obraId,
    quem: quem.id,
    quemNome: quem.nome,
    itens: linhas.map(({ item, codigo, descricao, unidade, quantidade, material }) => ({ item, codigo, descricao, unidade, quantidade, material })),
    urgente: extras.urgente,
    paraQuando: extras.urgente ? tempo.diaLocal() : extras.paraQuando,
    novoId: dados.novoId,
    agora: instante,
    fotos: extras.fotos,
  }, { itens: d.itens, pedidos: d.pedidos, compras: d.compras });
  if (extras.local && dados.idValido(extras.local)) pedido.local = extras.local;
  if (esperaItens(pedido)) {
    await dados.gravarVarios([{ colecao: 'pedidos', doc: pedido }]);
    await sessao.registrar(ctx.obraId, 'pediu material por foto', `pedidos/${pedido.id}`);
    return { pedido, cotacao: null, juntou: false, porFoto: true };
  }
  const feito = await encaminharEGravar(ctx, pedido, d.cotacoes, instante);
  await sessao.registrar(ctx.obraId, 'pediu material', `pedidos/${feito.pedido.id}`);
  return feito;
}

// Encaminha o pedido (já com itens) para a cotação e grava os dois juntos.
async function encaminharEGravar(ctx, pedido, cotacoes, instante) {
  const [lojas, contextoDePreco, numeroInicial] = await Promise.all([
    lojasConhecidas(ctx.obra), bases.contextoDaObra(ctx.obra).catch(() => null), numeroInicialDaCotacao(ctx.obra),
  ]);
  const padrao = lojasPadrao(pedido.itens, lojas, ctx.obra, contextoDePreco).map((l) => l.id);
  const r = encaminharPedido(pedido, { cotacoes, lojas: padrao, novoId: dados.novoId, agora: instante, numeroInicial });
  const cotacao = r.juntou ? { ...r.cotacao, lojas: [...new Set([...(r.cotacao.lojas || []), ...padrao])] } : r.cotacao;
  await dados.gravarVarios([{ colecao: 'pedidos', doc: r.pedido }, { colecao: 'cotacoes', doc: cotacao }]);
  return { pedido: r.pedido, cotacao, juntou: r.juntou };
}

// A montagem dos itens de um pedido por foto (quem compra), por pedido (sobrevive ao redesenho da tela).
const montagens = new Map();

function montagemDe(pedidoId) {
  if (!montagens.has(pedidoId)) montagens.set(pedidoId, { linhas: [], leitura: '' });
  return montagens.get(pedidoId);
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
  // As fotos do pedido: quem vê o pedido vê as fotos (a miniatura abre grande).
  const { fotos, faltam } = await fotosParaTela(fotosDoPedido(pedido.fotos));
  ctx.acoes({ 'ver-foto': acaoVerFoto(fotos) });
  const porFoto = esperaItens(pedido);
  const montar = porFoto && gestor ? await montagemDosItens(ctx, pedido, fotos) : '';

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
  const titulo = porFoto || (pedido.porFoto && !visao.itens.length) ? 'Pedido por foto' : resumoDasLinhas(visao.itens);
  return html`<div class="pilha compras" data-pedido="${pedido.id}"${pedido.porFoto ? cru(' data-por-foto') : ''}>
    ${cartao({
    titulo,
    sub: pedido.quemNome ? `Pedido por ${pedido.quemNome} em ${dataHora(visao.criadoEm)}` : `Pedido em ${dataHora(visao.criadoEm)}`,
    selos: [etiquetaDoPedido(visao.situacao), visao.urgente ? etiqueta('urgente', 'perigo') : '', porFoto ? etiqueta('pedido por foto', 'alerta') : ''],
    conteudo: html`${visao.itens.length ? html`<ul class="compras-linhas">${visao.itens.map((l) => html`<li class="compras-linha">${figuraDoMaterial(l)}<span>${textoDaLinha(l)}</span></li>`)}</ul>` : ''}
        ${porFoto ? html`<p class="mudo" data-espera-itens>${gestor ? 'Só a foto da lista: monte os itens abaixo para a cotação.' : 'Só a foto da lista: quem compra monta os itens a partir da foto.'}</p>` : ''}
        <p class="mudo">Para quando: <strong>${quando}</strong></p>
        <ol class="compras-andamento" data-andamento>${['pedido', 'cotando', 'comprado', 'chegou'].map((s) => html`<li data-feito="${passou(visao.situacao, s) ? 'sim' : 'nao'}">${s}</li>`)}</ol>
        ${visao.situacao === 'cancelado' ? nota({ tipo: 'perigo', texto: 'Este pedido foi cancelado.' }) : ''}
        ${guardado && guardado.texto ? html`<p class="mudo pequeno" data-guardado>${guardado.texto}</p>` : ''}`,
  })}
    ${fotos.length || faltam ? html`<div data-fotos-no-pedido>${secao(fotos.length + faltam === 1 ? 'Foto do pedido' : 'Fotos do pedido', miniaturas(fotos, { faltam }))}</div>` : ''}
    ${montar}
    ${gestor && (pedido.alertas || []).length && emAberto(pedido) ? secao('Alertas para quem compra', html`<div class="pilha-p" data-alertas>${pedido.alertas.map((a) => nota({ tipo: 'alerta', texto: a.texto }))}<p class="mudo pequeno">O alerta não segura o envio da cotação.</p></div>`, undefined, 'bandeira') : ''}
    ${gestor && cotacao ? cartao({
    titulo: `Cotação nº ${cotacao.numero}`,
    selos: [etiquetaDaCotacao(cotacao.situacao), cotacao.situacao === 'pronta' && !(cotacao.lojas || []).length ? etiqueta('sem loja', 'alerta') : ''],
    rodape: botao({ rotulo: 'Abrir a cotação', href: `#${rota(ctx, 'cotacao', cotacao.id)}`, tipo: 'secundario', largo: true }),
  }) : ''}
    ${chegadasDiferentes.length ? html`<div class="pilha-p" data-chegou-diferente>${chegadasDiferentes.map((c) => nota({ tipo: 'alerta', titulo: 'Chegou diferente do comprado.', texto: textoDasDiferencas(c.recebimento.diferencas) }))}
      ${gestor ? chegadasDiferentes.map((c, i) => botao({ rotulo: chegadasDiferentes.length === 1 ? 'Ver a compra' : `Ver a compra (${i + 1})`, href: `#${rota(ctx, 'compra', c.id)}`, tipo: 'secundario', largo: true })) : ''}</div>` : ''}
    ${notaEm ? html`<div data-nota-em-pedido>${secao('Nota da compra', cartaoDaNota(ctx, notaEm), undefined, 'notaFiscal')}</div>` : ''}
    ${aChegar.length ? secao('Chegou?', html`<div class="pilha-p">${aChegar.map((c, i) => botao({ rotulo: aChegar.length === 1 ? 'Confirmar a chegada' : `Confirmar a chegada (${i + 1})`, href: `#${rota(ctx, 'chegada', c.id)}`, largo: true, icone: 'camera' }))}</div>`, undefined, 'caminhao') : ''}
    ${ctx.pode('cancelarPedido') && emAberto(pedido) ? botao({ rotulo: 'Cancelar o pedido', acao: 'cancelar-pedido', tipo: 'perigo', largo: true }) : ''}
  </div>`;
}

/**
 * Pedido por foto: quem compra monta os itens (falando, escrevendo, escolhendo da lista ou pela IA, "Ler a foto").
 * "Pôr os itens e preparar a cotação" grava os itens no pedido e manda para a cotação, como um pedido novo.
 */
async function montagemDosItens(ctx, pedido, fotos) {
  const [{ itens }, comIA] = await Promise.all([lerDaObra(ctx.obraId, ['itens']), iaLigada()]);
  const material = itensDeMaterial(itens);
  const m = montagemDe(pedido.id);
  const leFoto = comIA && iaLeFoto() && fotos.length > 0;
  const organizado = acoesDoOrganizado(ctx, { r: m, itens, material, iaLigada: comIA });
  ctx.acoes({
    ...organizado.acoes,
    'ler-foto': async (el) => {
      const blob = await dados.lerArquivo(el.dataset.foto);
      if (!blob || !leFoto) return;
      organizado.mostrarLeitura(LEITURA.pensando);
      // A leitura por IA gasta Tijolos do app só quando a IA respondeu (permissoes.lerComIA, ação 'leituraIA').
      const catalogo = await bases.materiaisOuNada();
      const resposta = await lerFotoComIA(blob, itens, { obra: ctx.obraId }, { lugar: ctx.raiz.querySelector('[data-ia-pensando-pedido]'), catalogo });
      if (!resposta.ok) {
        organizado.mostrarLeitura('');
        if (!resposta.avisado && !resposta.cancelado) aviso(resposta.aviso || 'A IA não conseguiu ler a foto.', { tipo: 'erro' });
        return;
      }
      organizado.porNoPedido(linhasDaIA(resposta.linhas, itens, catalogo).map((l) => ({ ...l, iaSimulada: resposta.simulado })));
      organizado.mostrarLeitura(resposta.aviso ? `${LEITURA.ia} ${resposta.aviso}` : LEITURA.ia);
      aviso('A IA leu a foto. Confira cada linha.', { tipo: 'info' });
    },
    'montar-itens': async () => {
      const conferido = conferirLinhas(ctx.raiz, m.linhas, itens);
      if (!conferido.ok) {
        organizado.desenharLinhas();
        aviso(conferido.erro, { tipo: 'erro' });
        return;
      }
      if (!m.linhas.length) {
        aviso('Ponha pelo menos um item.', { tipo: 'erro' });
        return;
      }
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      const d = await lerDaObra(ctx.obraId, ['itens', 'pedidos', 'compras', 'cotacoes']);
      const atual = d.pedidos.find((p) => p.id === pedido.id);
      if (!esperaItens(atual)) {
        aviso('Este pedido já tem itens ou não está mais em aberto.', { tipo: 'erro' });
        return;
      }
      const instante = tempo.agora();
      const comItens = itensDoPedidoPorFoto(atual, m.linhas.map(({ item, codigo, descricao, unidade, quantidade, material }) => ({ item, codigo, descricao, unidade, quantidade, material })), { itens: d.itens, pedidos: d.pedidos, compras: d.compras }, { agora: instante });
      const feito = await encaminharEGravar(ctx, comItens, d.cotacoes, instante);
      await sessao.registrar(ctx.obraId, 'montou os itens do pedido por foto', `pedidos/${pedido.id}`);
      montagens.delete(pedido.id);
      aviso(feito.juntou ? 'Itens no pedido. Ele entrou na cotação que ainda não foi enviada.' : 'Itens no pedido. A cotação está pronta.', { tipo: 'ok' });
    },
  });
  const comLeitura = leFoto ? html`<div class="acoes-lado" data-ler-fotos>${fotos.map((f, i) => botao({ rotulo: fotos.length === 1 ? 'Ler a foto' : `Ler a foto ${i + 1}`, acao: 'ler-foto', dados: { foto: f.id }, tipo: 'secundario' }))}</div>` : '';
  return html`<div data-montar-itens>${secao('Montar os itens', html`<div class="pilha">
    ${comLeitura}
    <form data-acao="por-texto" class="pilha-p" novalidate>
      ${campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: 'O que está na foto?', linhas: 2, maximo: 500, exemplo: '10 sacos de cimento e 2 metros de areia', dica: 'Fale ou escreva os itens da foto.' })}
      ${botao({ rotulo: 'Entender e pôr no pedido', envia: true, tipo: 'secundario', largo: true })}
      <p class="mudo pequeno" data-leitura role="status"${m.leitura ? '' : cru(' hidden')}>${m.leitura}</p>
      <div data-ia-pensando-pedido></div>
      <div data-ia-falha-pedido></div>
      ${comIA ? linhaDePrivacidade() : ''}
    </form>
    ${material.length ? html`<form data-acao="por-item" class="pilha-p" novalidate>
      ${campo({ tipo: 'select', nome: 'item', rotulo: 'Item da lista da obra', opcoes: [{ valor: '', rotulo: 'Escolha um item' }, ...opcoesDeItens(material, [], [])] })}
      ${campo({ nome: 'quantidade', rotulo: 'Quantidade', modo: 'decimal', exemplo: '10' })}
      <p class="campo-erro" data-erro hidden>Escolha o item e a quantidade.</p>
      ${botao({ rotulo: 'Pôr no pedido', envia: true, tipo: 'secundario', largo: true })}
    </form>` : ''}
    <div data-lugar-das-linhas>${linhasOrganizadas(m.linhas, { vazio: 'Nenhum item ainda. Leia a foto e ponha os itens.' })}</div>
    ${listaDeUnidades()}
    ${botao({ rotulo: 'Adicionar item', acao: 'adicionar-item', icone: 'mais', tipo: 'texto' })}
    ${botao({ rotulo: 'Pôr os itens e preparar a cotação', acao: 'montar-itens', largo: true, icone: 'certo' })}
  </div>`, undefined, 'caderneta')}</div>`;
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

