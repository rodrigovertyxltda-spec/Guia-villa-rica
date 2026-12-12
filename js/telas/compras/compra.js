// "Comprei" (de uma proposta, de uma cotação ou direto no balcão), a compra (nota, situação fiscal, alerta de
// preço acima do mercado, troca ou devolução), a chegada do material com foto e a lista de compras da obra.
// Valor de compra e nome de loja só aparecem para quem pode ver (critério 4): a tela nem escreve o valor no HTML.

import { figuraDoMaterial } from '../../figura-do-material.js';
import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as bases from '../../bases.js';
import * as ia from '../../servicos/ia.js';
import * as permissoes from '../../permissoes.js';
import { verPendente, pegarPendente, esquecerPendente, anotarLeitura, moverPendentes } from '../inicio/pendentes.js';
import { obraDoDestino } from '../inicio/obra-atual.js';
import { marcaLidoPelaIA, linhaDePrivacidade, pensandoEm } from '../ia-selo.js';
import { campoComVoz } from '../voz.js';
import { campoComDuvida } from '../duvida.js';
import {
  html, botao, campo, cartao, lista, nota, secao, etiqueta, selo, aviso, copiar, dinheiro, lerDinheiro, vazio,
  data as dataNaTela, dataHora, numero, linhaValor, escolherArquivo, reduzirImagem,
} from '../../ui.js';
import { vale, porId, normalizar, UFS } from '../../nucleo/modelo.js';
import { lerQuantidade, vezes, somar } from '../../nucleo/dinheiro.js';
import { aposCompra, aposChegada, cotacaoSemPedidosCancelados } from '../../nucleo/pedidos.js';
import {
  mesDaTabelaDaObra, obraUsaExemplo, itensCompradosAcimaDoPreco, valorLiquidoDaCompra,
} from '../../nucleo/orcamento.js';
import {
  rota, lerDaObra, lerDaMesmaObra, quemAge, exigir, lojasConhecidas, lojasPorId, lojasDaCasa, itensDeMaterial, opcoesDeItens,
  etiquetaFiscal, NOME_FISCAL, PENDENCIA_FISCAL, textoDaLinha, resumoDasLinhas, naoAchado, semAcesso, abasDeCompras,
  veListaDeCompras, gereAObra, limpo,
} from './comum.js';

// Arquivos escolhidos na tela e ainda não guardados na compra (foto da nota, da chegada, da devolução).
const escolhidos = new Map();
// O que a IA leu da nota que veio da barra de baixo, por compra: a tela da compra preenche o formulário da nota com a
// marca "lido pela IA, confira" (a pessoa confere e toca "Guardar a nota").
const lidasDaNota = new Map();

/** A nota que veio da barra de baixo (câmera ou anexo): mostra o arquivo e, com a IA, "Ler a nota". */
function cartaoDaNotaDaBarra(p, comIA) {
  const lida = p.lida && p.lida.campos ? p.lida.campos : null;
  const imagem = /^image\//.test(p.arquivo.type || '');
  return html`<div data-nota-da-barra>${cartao({
    titulo: 'Nota escolhida',
    sub: `${p.nome}. Ela vai junto com a compra: depois de registrar, confira os dados da nota e guarde.`,
    conteudo: lida ? html`<div class="pilha-p" data-nota-lida>
        ${lida.numero ? linhaValor('Número', html`${lida.numero} ${marcaLidoPelaIA()}`) : ''}
        ${lida.data ? linhaValor('Data', html`${dataNaTela(lida.data)} ${marcaLidoPelaIA()}`) : ''}
      </div>` : '',
    rodape: html`<div class="acoes">
      ${comIA && imagem && !lida ? botao({ rotulo: 'Ler a nota', acao: 'ler-nota-da-barra', icone: 'documento', tipo: 'secundario', largo: true }) : ''}
      ${comIA && imagem && !lida ? linhaDePrivacidade() : ''}
      ${botao({ rotulo: 'Tirar a nota', acao: 'tirar-nota-da-barra', tipo: 'texto' })}
    </div>`,
  })}</div>`;
}

function valorEmTexto(centavos) {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return '';
  return (centavos / 100).toFixed(2).replace('.', ',');
}

function quantidadeEmTexto(q) {
  if (typeof q !== 'number' || !Number.isFinite(q)) return '';
  return String(Math.round(q * 1000) / 1000).replace('.', ',');
}

// A linha de compra casa com a linha de pedido pelo item da lista ou, fora da lista, pelo código ou pela descrição.
function chaveDeCompra(linha) {
  if (linha && linha.item) return `item:${linha.item}`;
  return `livre:${normalizar(linha && linha.codigo) || normalizar(linha && linha.descricao)}`;
}

/** Quanto de cada linha da cotação já foi comprado nas compras dela. */
function compradoPorLinha(cotacao, compras) {
  const total = new Map();
  for (const c of compras || []) {
    if (!vale(c) || c.cotacao !== cotacao.id) continue;
    for (const l of c.itens || []) total.set(chaveDeCompra(l), (total.get(chaveDeCompra(l)) || 0) + (Number(l.quantidade) || 0));
  }
  return (cotacao.itens || []).map((l) => total.get(chaveDeCompra(l)) || 0);
}

/** Cartão "Peça a nota em nome de…", para mostrar no balcão. Não sai por link. */
export function cartaoDaNota(ctx, notaEm) {
  if (!ctx.pode('verCartaoNota')) return '';
  const nome = notaEm && notaEm.nome ? String(notaEm.nome) : '';
  const documento = notaEm && notaEm.documento ? String(notaEm.documento) : '';
  if (!nome && !documento) {
    return nota({ tipo: 'alerta', titulo: 'Em nome de quem sai a nota?', texto: 'A obra ainda não tem esse dado. Quem gere a obra informa na primeira compra.' });
  }
  return html`<div class="compras-cartao-nota" data-cartao-nota>
    <p class="rotulo">Peça a nota em nome de</p>
    <p class="compras-cartao-nome">${nome}</p>
    ${documento ? html`<p class="compras-cartao-doc">${documento}</p>` : ''}
    ${botao({ rotulo: 'Copiar', acao: 'copiar-nota', icone: 'copiar', tipo: 'secundario' })}
  </div>`;
}

/**
 * Em nome de quem sai a nota: o que quem gere a obra informou (obra, depois casa) ou, para quem abre o cofre,
 * o faturamento dos dados de compra do cofre (casa.compras.faturamento: nome e linhas com CNPJ e endereço).
 * O faturamento fica só no cartão para mostrar no balcão: nunca vai para link nem mensagem (regra 6).
 */
export async function notaEmDaObra(obra, ctx) {
  if (obra && obra.notaEm && (obra.notaEm.nome || obra.notaEm.documento)) return obra.notaEm;
  if (obra && obra.casa && dados.idValido(obra.casa)) {
    const casa = await dados.ler('casas', obra.casa);
    if (casa && casa.notaEm && (casa.notaEm.nome || casa.notaEm.documento)) return casa.notaEm;
    const faturamento = casa && casa.compras && casa.compras.faturamento;
    if (faturamento && ctx && ctx.pode('abrirCofre')) {
      const nome = typeof faturamento.titulo === 'string' ? faturamento.titulo.trim() : '';
      const linhas = Array.isArray(faturamento.linhas) ? faturamento.linhas.filter((l) => typeof l === 'string' && l.trim()) : [];
      if (nome || linhas.length) return { nome: nome || linhas[0], documento: (nome ? linhas : linhas.slice(1)).join(' · ') };
    }
  }
  return null;
}

export function acaoCopiarNota(notaEm) {
  return async () => {
    const texto = [notaEm && notaEm.nome, notaEm && notaEm.documento].filter(Boolean).join('\n');
    aviso((await copiar(texto)) ? 'Dados da nota copiados.' : 'Não deu para copiar.', { tipo: 'info' });
  };
}

// ───────────────────────── "Comprei" ─────────────────────────

async function renderComprei(ctx, _obra, origemId) {
  if (!ctx.pode('registrarCompra')) return semAcesso(ctx, 'Quem registra a compra é quem compra na obra.');
  let proposta = null;
  let cotacao = null;
  if (origemId) {
    proposta = await lerDaMesmaObra('propostas', origemId, ctx.obraId);
    cotacao = await lerDaMesmaObra('cotacoes', proposta ? proposta.cotacao : origemId, ctx.obraId);
    if (!cotacao) return naoAchado(ctx, 'Cotação não encontrada');
    if (cotacao.situacao === 'cancelada') {
      return html`<div class="pilha compras">${nota({ tipo: 'alerta', texto: 'Esta cotação foi cancelada.' })}${botao({ rotulo: 'Voltar para Compras', href: `#${rota(ctx, 'compras')}`, tipo: 'secundario', largo: true })}</div>`;
    }
  }
  const [d, lojas, notaEm] = await Promise.all([lerDaObra(ctx.obraId, ['itens', 'compras', 'etapas', 'locais']), lojasConhecidas(ctx.obra), notaEmDaObra(ctx.obra, ctx)]);
  const porLoja = lojasPorId(lojas);
  // Quem registra a compra sem ver loja ou sem ver preço não recebe o nome da loja nem os preços da proposta
  // na tela (critério 4): escreve a loja e o que pagou.
  const veLoja = ctx.pode('verLoja');
  const vePreco = ctx.pode('verPrecos');
  const lojaFixa = proposta ? (porLoja.get(proposta.loja) || { id: proposta.loja, nome: 'Loja' }) : null;
  const nomeDaLojaFixa = lojaFixa && veLoja ? lojaFixa.nome || 'Loja' : 'Loja';
  const linhas = cotacao ? (cotacao.itens || []) : [];
  const jaComprado = cotacao ? compradoPorLinha(cotacao, d.compras) : [];
  const restante = linhas.map((l, i) => Math.max(0, (Number(l.quantidade) || 0) - jaComprado[i]));
  const precoDaLinha = linhas.map((l, i) => {
    const p = proposta && vePreco ? (proposta.precos || []).find((x) => x.indice === i) : null;
    return p && Number(p.preco) > 0 ? Math.round(Number(p.preco)) : null;
  });
  // O frete da proposta entra só na primeira compra feita por ela: comprar o resto não paga o frete de novo
  // (quem pagou outro frete escreve no campo).
  const jaComprouDaProposta = Boolean(proposta) && d.compras.some((c) => vale(c) && c.proposta === proposta.id);
  const freteInicial = proposta && vePreco && !jaComprouDaProposta ? Math.max(0, Number(proposta.frete) || 0) : 0;
  const totalInicial = proposta && vePreco
    ? somar(linhas.map((l, i) => (precoDaLinha[i] ? vezes(restante[i], precoDaLinha[i]) : 0))) + freteInicial
    : null;
  const material = itensDeMaterial(d.itens);
  const pedeNotaEm = !notaEm && gereAObra(ctx);
  // A cidade da obra também é perguntada aqui, na primeira compra, e não ao criar a obra (conferência da junção A1,
  // 07/12/2026). Vai na mensagem de cotação para a loja ("Cidade da obra").
  const pedeCidade = gereAObra(ctx) && !limpo(ctx.obra && ctx.obra.cidade) && !(ctx.obra && ctx.obra.uf);
  let valorTocado = false;
  // A nota que veio da barra de baixo da tela inicial, e a linha "Obra: <nome>" com "Trocar" (a compra direta pode
  // trocar de obra; a de uma cotação é da obra da cotação).
  const daBarra = verPendente('nota', ctx.obraId);
  const comIA = daBarra ? (await ia.estado()).ligada === true : false;
  const destino = origemId ? null : await obraDoDestino(ctx, 'comprei', moverPendentes);
  const lidaDaBarra = daBarra && daBarra.lida && daBarra.lida.campos ? daBarra.lida.campos : null;

  const recalcular = (form) => {
    if (valorTocado || !cotacao) return;
    let total = 0;
    linhas.forEach((l, i) => {
      const q = lerQuantidade(form.elements[`q-${i}`] ? form.elements[`q-${i}`].value : '') || 0;
      const p = form.elements[`p-${i}`] && form.elements[`p-${i}`].value ? lerDinheiro(form.elements[`p-${i}`].value) : null;
      if (q > 0 && p) total += vezes(q, p);
    });
    const frete = form.elements.frete && form.elements.frete.value ? (lerDinheiro(form.elements.frete.value) || 0) : 0;
    if (form.elements.valor) form.elements.valor.value = total + frete > 0 ? valorEmTexto(total + frete) : '';
  };

  ctx.acoes({
    ...(destino ? destino.acoes : {}),
    'tirar-nota-da-barra': () => {
      esquecerPendente('nota', ctx.obraId);
      ctx.atualizar();
    },
    // A leitura da nota pela IA passa pela porta dos Tijolos do app (ação 'leituraIA'): só gasta quando a IA respondeu.
    'ler-nota-da-barra': async (el) => {
      const p = verPendente('nota', ctx.obraId);
      if (!p) return;
      el.disabled = true;
      const r = await permissoes.lerComIA({ obra: ctx.obraId, motivo: 'Leitura da nota (IA)' }, () => ia.lerNota(p.arquivo));
      el.disabled = false;
      if (!r.ok) return;
      const lida = r.resposta;
      if (!lida || lida.ok !== true) {
        aviso((lida && lida.aviso) || 'A IA não conseguiu ler a nota. Preencha à mão.', { tipo: 'info' });
        return;
      }
      anotarLeitura('nota', ctx.obraId, { campos: lida.campos || {} });
      aviso('A IA leu a nota. Confira cada campo.', { tipo: 'info' });
      ctx.atualizar();
    },
    recalcular: (el) => recalcular(el.closest('form')),
    'valor-tocado': () => { valorTocado = true; },
    'copiar-nota': acaoCopiarNota(notaEm),
    'registrar-compra': async (form, evento, v) => {
      const erro = form.querySelector('[data-erro]');
      const falha = (texto) => {
        erro.textContent = texto;
        erro.hidden = false;
      };
      // Valor digitado que não dá para ler recusa com recado (nunca vira outro valor nem zero escondido).
      const ilegivel = [];
      const lerPreco = (texto, nome) => {
        if (!limpo(texto)) return null;
        const centavos = lerDinheiro(texto);
        if (centavos === null) ilegivel.push(nome);
        return centavos;
      };
      const itensDaCompra = [];
      if (cotacao) {
        linhas.forEach((l, i) => {
          const q = lerQuantidade(v[`q-${i}`]);
          if (q === null || q <= 0) return;
          const p = lerPreco(v[`p-${i}`], `o preço de ${l.descricao || 'um item'}`);
          itensDaCompra.push({ item: l.item || null, codigo: l.codigo || '', descricao: l.descricao || '', unidade: l.unidade || '', quantidade: q, valor: p && p > 0 ? vezes(q, p) : 0 });
        });
        if (!itensDaCompra.length && !ilegivel.length) {
          falha('Escreva quanto comprou de pelo menos um item.');
          return;
        }
      } else {
        const q = lerQuantidade(v['q-0']);
        const item = material.find((i) => i.id === v.item) || null;
        const descricao = item ? item.descricao : limpo(v.descricao, 120);
        if (q !== null && q > 0 && (item || descricao)) {
          const p = lerPreco(v['p-0'], 'o preço unitário');
          itensDaCompra.push({ item: item ? item.id : null, codigo: item ? item.codigo || '' : '', descricao: descricao || '', unidade: item ? item.unidade || '' : 'un', quantidade: q, valor: p && p > 0 ? vezes(q, p) : 0 });
        }
      }
      const frete = lerPreco(v.frete, 'o frete') || 0;
      const digitado = lerPreco(v.valor, 'o valor pago');
      if (ilegivel.length) {
        falha(`Não deu para ler ${ilegivel.join(', ')}. Escreva só o valor em reais, como 1.234,56.`);
        return;
      }
      const valor = digitado !== null ? digitado : somar(itensDaCompra.map((l) => l.valor)) + frete;
      if (!Number.isSafeInteger(valor) || valor <= 0) {
        falha('Escreva o valor pago.');
        return;
      }
      let lojaId = null;
      let lojaNome = '';
      if (lojaFixa) {
        lojaId = lojaFixa.id;
        lojaNome = lojaFixa.nome || '';
      } else if (veLoja && v.loja && porLoja.has(v.loja) && !limpo(v.lojaNome)) {
        lojaId = v.loja;
        lojaNome = porLoja.get(v.loja).nome || '';
      } else {
        lojaNome = limpo(v.lojaNome, 120);
      }
      if (!lojaNome) {
        falha('Diga em que loja comprou.');
        return;
      }
      erro.hidden = true;
      if (!(await exigir(ctx, 'registrarCompra'))) return;
      const instante = tempo.agora();
      const quem = quemAge(ctx);
      const compra = {
        id: dados.novoId(),
        obra: ctx.obraId,
        cotacao: cotacao ? cotacao.id : null,
        proposta: proposta ? proposta.id : null,
        loja: lojaId,
        lojaNome,
        tipo: v.tipo === 'servico' ? 'servico' : 'material',
        itens: itensDaCompra,
        valor,
        data: /^\d{4}-\d{2}-\d{2}$/.test(v.data || '') ? v.data : tempo.diaLocal(),
        nota: null,
        situacaoFiscal: v.fiscal === 'nota-outro-nome' ? 'nota-outro-nome' : 'sem-nota',
        tabelaMes: mesDaTabelaDaObra(ctx.obra),
        recebimento: null,
        devolucao: null,
        quem: quem.id,
        quemNome: quem.nome,
      };
      const pares = [{ colecao: 'compras', doc: compra }];
      if (cotacao) {
        const [atual, compras, pedidos, cotacoes] = await Promise.all([
          dados.ler('cotacoes', cotacao.id),
          dados.listar('compras', { obra: ctx.obraId }),
          dados.listar('pedidos', { obra: ctx.obraId }),
          dados.listar('cotacoes', { obra: ctx.obraId }),
        ]);
        const r = aposCompra(atual, pedidos, { agora: instante, compras: [...compras.filter((c) => c.cotacao === atual.id), compra] });
        pares.push({ colecao: 'cotacoes', doc: r.cotacao });
        for (const p of r.pedidos) pares.push({ colecao: 'pedidos', doc: p });
        // Cotação nova feita para outra loja com os mesmos pedidos: quando eles acabam, ela fecha também.
        if (r.cotacao.situacao === 'comprada') {
          const mudados = new Map(r.pedidos.map((p) => [p.id, p]));
          const todos = pedidos.map((p) => mudados.get(p.id) || p);
          for (const outra of cotacoes) {
            if (!vale(outra) || outra.id === atual.id || !['pronta', 'enviada', 'respondida'].includes(outra.situacao)) continue;
            if (!(outra.pedidos || []).some((id) => (atual.pedidos || []).includes(id))) continue;
            const depois = cotacaoSemPedidosCancelados(outra, todos, { agora: instante });
            if (depois.situacao !== outra.situacao) pares.push({ colecao: 'cotacoes', doc: depois });
          }
        }
      }
      await dados.gravarVarios(pares);
      // A nota da barra vai junto: o arquivo fica escolhido na tela da compra, onde a pessoa confere e guarda.
      const notaDaBarra = pegarPendente('nota', ctx.obraId);
      if (notaDaBarra) {
        const pronto = /^image\//.test(notaDaBarra.arquivo.type || '') ? await reduzirImagem(notaDaBarra.arquivo) : notaDaBarra.arquivo;
        const id = await dados.gravarArquivo(pronto, { nome: notaDaBarra.nome || 'Nota' });
        escolhidos.set(`${compra.id}:nota`, { id, nome: notaDaBarra.nome || 'Nota' });
        if (notaDaBarra.lida && notaDaBarra.lida.campos) lidasDaNota.set(compra.id, notaDaBarra.lida.campos);
      }
      if (pedeNotaEm && (limpo(v.notaNome) || limpo(v.notaDocumento))) {
        const notaEm = { nome: limpo(v.notaNome, 120), documento: limpo(v.notaDocumento, 30) };
        const obra = await dados.alterar('obras', ctx.obraId, { notaEm });
        // A casa sem nota fica com esta também (como em Notas e contador): a obra nova na mesma casa herda dela.
        const casa = obra && dados.idValido(obra.casa) ? await dados.ler('casas', obra.casa) : null;
        if (casa && !casa.removido && !(casa.notaEm && (casa.notaEm.nome || casa.notaEm.documento))) await dados.alterar('casas', casa.id, { notaEm });
      }
      const cidade = pedeCidade ? limpo(v.cidade, 80) : '';
      const uf = pedeCidade && UFS.includes(v.uf) ? v.uf : '';
      if (cidade || uf) {
        const obra = await dados.alterar('obras', ctx.obraId, { cidade, uf });
        const casa = obra && dados.idValido(obra.casa) ? await dados.ler('casas', obra.casa) : null;
        if (casa && !casa.removido && !casa.cidade && !casa.uf) await dados.alterar('casas', casa.id, { cidade, uf });
      }
      await sessao.registrar(ctx.obraId, 'registrou compra', `compras/${compra.id}`);
      aviso('Compra registrada.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'compra', compra.id));
    },
  });

  const camposDaCotacao = linhas.map((l, i) => html`<fieldset class="compras-linha-form" data-linha="${i}">
    <legend>${l.descricao || l.codigo || 'item'} (${l.unidade || 'un'})</legend>
    ${jaComprado[i] > 0 ? html`<p class="mudo pequeno">Já comprado: ${numero(jaComprado[i])} de ${numero(Number(l.quantidade) || 0)}</p>` : ''}
    <div class="grade-2" data-mudou="recalcular">
      ${campo({ nome: `q-${i}`, rotulo: 'Quantidade comprada', modo: 'decimal', valor: quantidadeEmTexto(restante[i]) })}
      ${campo({ nome: `p-${i}`, rotulo: 'Preço por unidade (R$)', modo: 'decimal', valor: valorEmTexto(precoDaLinha[i]), exemplo: '0,00' })}
    </div>
  </fieldset>`);

  // Sem proposta, a pessoa diz a loja: primeiro as da cotação, depois as outras da obra, ou escreve o nome.
  const daCotacao = cotacao ? (cotacao.lojas || []).map((id) => porLoja.get(id)).filter(Boolean) : [];
  const outrasLojas = lojasDaCasa(lojas).filter((l) => !daCotacao.some((x) => x.id === l.id));
  const opcoesDeLoja = [
    ...[...daCotacao, ...outrasLojas].map((l) => ({ valor: l.id, rotulo: l.nome || 'Loja' })),
    { valor: '', rotulo: 'Outra loja (escreva abaixo)' },
  ];
  let camposDaLoja = '';
  if (!lojaFixa) {
    // Sem "ver loja", nada de lista com o nome das lojas da obra: a pessoa escreve onde comprou.
    camposDaLoja = veLoja
      ? html`${campo({ tipo: 'select', nome: 'loja', rotulo: 'Loja', valor: opcoesDeLoja[0].valor, opcoes: opcoesDeLoja })}
        ${campo({ nome: 'lojaNome', rotulo: 'Nome da loja (se não está na lista)', maximo: 120 })}`
      : campo({ nome: 'lojaNome', rotulo: 'Nome da loja', maximo: 120 });
  }
  return html`<div class="pilha compras" data-comprei="${proposta ? 'proposta' : (cotacao ? 'cotacao' : 'direta')}">
    ${destino ? destino.linha : ''}
    ${daBarra ? cartaoDaNotaDaBarra(daBarra, comIA) : ''}
    ${cotacao ? cartao({
    titulo: lojaFixa ? nomeDaLojaFixa : `Cotação nº ${cotacao.numero}`,
    sub: proposta ? `Proposta da cotação nº ${cotacao.numero}. Dá para comprar só parte: o que sobrar continua em aberto.` : 'Comprou em outra loja ou sem proposta registrada. Dá para comprar só parte.',
    conteudo: totalInicial !== null ? linhaValor('Total pela proposta', html`<span class="dinheiro" data-total-proposta>${dinheiro(totalInicial)}</span>`) : '',
  }) : nota({ tipo: 'info', texto: 'Compra direta no balcão, sem pedido. Se tiver os itens, ponha um; se não, só o valor.' })}
    ${cartaoDaNota(ctx, notaEm)}
    <form data-acao="registrar-compra" class="pilha" novalidate>
      ${campoComDuvida(camposDaLoja, 'compras', { rotulo: 'lançar a compra' })}
      ${cotacao ? camposDaCotacao : html`
        ${campo({ tipo: 'select', nome: 'tipo', rotulo: 'É compra de', opcoes: [{ valor: 'material', rotulo: 'Material' }, { valor: 'servico', rotulo: 'Serviço' }] })}
        ${material.length ? campo({ tipo: 'select', nome: 'item', rotulo: 'Item da lista (opcional)', opcoes: [{ valor: '', rotulo: 'Sem item da lista' }, ...opcoesDeItens(material, d.etapas, d.locais)] }) : ''}
        ${campo({ nome: 'descricao', rotulo: 'O que comprou (se não está na lista)', maximo: 120 })}
        <div class="grade-2">
          ${campo({ nome: 'q-0', rotulo: 'Quantidade', modo: 'decimal' })}
          ${campo({ nome: 'p-0', rotulo: 'Preço por unidade (R$)', modo: 'decimal', exemplo: '0,00' })}
        </div>`}
      ${cotacao ? html`<div data-mudou="recalcular">${campo({ nome: 'frete', rotulo: 'Frete (R$)', modo: 'decimal', valor: valorEmTexto(freteInicial) })}</div>` : ''}
      <div data-mudou="valor-tocado">${campo({ nome: 'valor', rotulo: 'Valor pago (R$)', modo: 'decimal', valor: totalInicial ? valorEmTexto(totalInicial) : (lidaDaBarra && lidaDaBarra.valor ? valorEmTexto(lidaDaBarra.valor) : ''), dica: lidaDaBarra && lidaDaBarra.valor && !totalInicial ? 'Lido pela IA, confira.' : 'Se negociou um valor menor, corrija aqui.', exemplo: '0,00' })}${lidaDaBarra && lidaDaBarra.valor && !totalInicial ? html` ${marcaLidoPelaIA()}` : ''}</div>
      <div class="grade-2">
        <div>${campo({ tipo: 'date', nome: 'data', rotulo: 'Data da compra', valor: lidaDaBarra && lidaDaBarra.data ? lidaDaBarra.data : tempo.diaLocal(), ...(lidaDaBarra && lidaDaBarra.data ? { dica: 'Lido pela IA, confira.' } : {}) })}${lidaDaBarra && lidaDaBarra.data ? html` ${marcaLidoPelaIA()}` : ''}</div>
        ${campo({ tipo: 'select', nome: 'fiscal', rotulo: 'Nota', opcoes: [{ valor: 'sem-nota', rotulo: 'Anexo depois' }, { valor: 'nota-outro-nome', rotulo: 'Saiu em outro nome' }] })}
      </div>
      ${pedeNotaEm ? html`<fieldset class="compras-linha-form"><legend>Em nome de quem saem as notas da obra</legend>
        ${campo({ nome: 'notaNome', rotulo: 'Nome', maximo: 120 })}
        ${campo({ nome: 'notaDocumento', rotulo: 'CPF ou CNPJ', modo: 'numeric', maximo: 30 })}
      </fieldset>` : ''}
      ${pedeCidade ? html`<fieldset class="compras-linha-form" data-cidade-da-obra><legend>Cidade da obra</legend>
        <div class="dupla">
          ${campo({ nome: 'cidade', rotulo: 'Cidade', maximo: 80, completar: 'address-level2' })}
          ${campo({ nome: 'uf', rotulo: 'UF', tipo: 'select', valor: '', opcoes: [{ valor: '', rotulo: 'UF' }, ...UFS.map((x) => ({ valor: x, rotulo: x }))] })}
        </div>
      </fieldset>` : ''}
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: 'Registrar a compra', envia: true, largo: true, icone: 'certo' })}
    </form>
  </div>`;
}

// ───────────────────────── a compra ─────────────────────────

async function arquivoNaTela(id, rotulo) {
  if (!id) return '';
  const [endereco, info] = await Promise.all([dados.enderecoDoArquivo(id), dados.infoArquivo(id)]);
  if (!endereco) return html`<p class="mudo pequeno">Arquivo não encontrado neste aparelho.</p>`;
  if (info && /^image\//.test(info.tipo || '')) return html`<img class="compras-foto" src="${endereco}" alt="${rotulo}">`;
  return html`<a class="botao botao-secundario" href="${endereco}" target="_blank" rel="noopener" download="${info && info.nome ? info.nome : 'nota'}"><span>Abrir ${rotulo.toLowerCase()}</span></a>`;
}

async function escolherEGuardar(chave, o, rotulo, onde) {
  const arquivo = await escolherArquivo(o);
  if (!arquivo) return null;
  const pronto = /^image\//.test(arquivo.type || '') ? await reduzirImagem(arquivo) : arquivo;
  const id = await dados.gravarArquivo(pronto, { nome: arquivo.name || rotulo });
  escolhidos.set(chave, { id, nome: arquivo.name || rotulo, tipo: pronto.type || arquivo.type || '' });
  if (onde) onde.textContent = `${rotulo}: ${arquivo.name || 'escolhida'}`;
  return id;
}

function textoDoAcima(a, unidade, exemplo) {
  return html`${a.descricao}: pago ${dinheiro(a.precoPago)} por ${unidade || 'unidade'}; preço de mercado ${dinheiro(a.precoDeReferencia)}${exemplo ? html` ${selo('exemplo')}` : ''}`;
}

async function renderCompra(ctx, _obra, compraId) {
  ctx.observar(['compras']);
  if (!veListaDeCompras(ctx) && !ctx.pode('anexarNota')) return semAcesso(ctx, 'As compras são de quem compra e de quem recebe o material.');
  const compra = await lerDaMesmaObra('compras', compraId, ctx.obraId);
  if (!compra) return naoAchado(ctx, 'Compra não encontrada');
  const precos = ctx.pode('verPrecos');
  const verLoja = ctx.pode('verLoja');
  const fiscal = precos || ctx.pode('registrarCompra') || ctx.pode('anexarNota');
  const notaEm = await notaEmDaObra(ctx.obra, ctx);

  let acima = [];
  if (precos && (compra.itens || []).length) {
    const [{ itens }, contexto] = await Promise.all([lerDaObra(ctx.obraId, ['itens']), bases.contextoDaObra(ctx.obra).catch(() => null)]);
    if (contexto) {
      const mapa = porId(itens);
      acima = itensCompradosAcimaDoPreco({ compras: [compra], itens }, contexto).map((a) => ({ ...a, unidade: (mapa.get(a.item) || {}).unidade || a.unidade }));
    }
  }
  const exemplo = obraUsaExemplo(ctx.obra);
  const [fotoDaNota, fotoDaChegada, fotoDaDevolucao] = await Promise.all([
    fiscal && compra.nota ? arquivoNaTela(compra.nota.arquivo, 'Foto da nota') : '',
    compra.recebimento ? arquivoNaTela(compra.recebimento.foto, 'Foto da chegada') : '',
    precos && compra.devolucao ? arquivoNaTela(compra.devolucao.foto, 'Foto da devolução') : '',
  ]);
  const chaveNota = `${compra.id}:nota`;
  const chaveDevolucao = `${compra.id}:devolucao`;
  const lida = !compra.nota ? lidasDaNota.get(compra.id) || null : null;
  const pelaIA = (campoLido) => (lida && lida[campoLido] ? html` ${marcaLidoPelaIA()}` : '');
  // Com a IA ligada (dentro do Claude) e uma foto escolhida: o botão "Ler a nota com a IA" (a leitura gasta pela porta
  // dos Tijolos do app, só quando a IA respondeu); o que ela leu entra nos campos com "lido pela IA, confira".
  const estadoDaIA = await Promise.resolve().then(() => ia.estado()).catch(() => null);
  const escolhidaAgora = escolhidos.get(chaveNota);
  const podeLerComIA = Boolean(estadoDaIA && estadoDaIA.ligada && estadoDaIA.imagens && escolhidaAgora && /^image\//.test(escolhidaAgora.tipo || '') && !lida);

  ctx.acoes({
    'copiar-nota': acaoCopiarNota(notaEm),
    // Da compra para as pendências fiscais da obra: a lista de compras já filtrada.
    'ver-pendencias': () => {
      filtros.set(ctx.obraId, { situacao: 'todas', nota: 'pendencia' });
      ctx.ir(rota(ctx, 'lista-de-compras'));
    },
    'escolher-nota': async () => {
      const onde = ctx.raiz.querySelector('[data-nota-escolhida]');
      const id = await escolherEGuardar(chaveNota, { aceita: 'image/*,application/pdf' }, 'Nota', onde);
      if (!id) return;
      lidasDaNota.delete(compra.id);
      const e = await Promise.resolve().then(() => ia.estado()).catch(() => null);
      if (e && e.ligada) {
        ctx.atualizar(); // aparece o "Ler a nota com a IA" (foto) ou o aviso de PDF
        return;
      }
      // Sem IA: como sempre (a leitura da nota é simulação neste link; os campos são preenchidos à mão).
      const lida = await ia.lerNota();
      if (lida && lida.aviso) aviso(lida.aviso, { tipo: 'info' });
    },
    'ler-nota-com-ia': async (el) => {
      const escolhido = escolhidos.get(chaveNota);
      const blob = escolhido ? await dados.lerArquivo(escolhido.id) : null;
      if (!blob) return;
      el.disabled = true;
      const lugar = ctx.raiz.querySelector('[data-ia-pensando-nota]');
      const vez = lugar ? pensandoEm(lugar) : null;
      let r;
      try {
        r = await permissoes.lerComIA({ obra: ctx.obraId, motivo: 'Leitura da nota (IA)' },
          () => ia.lerNota(blob, vez ? { aoComecar: vez.aoComecar, aoTerminar: vez.aoTerminar } : {}));
      } finally {
        if (vez) vez.aoTerminar();
        el.disabled = false;
      }
      if (!r || !r.ok) return;
      const lida = r.resposta;
      if (!lida || lida.ok !== true) {
        aviso((lida && lida.aviso) || 'A IA não conseguiu ler a nota. Preencha à mão.', { tipo: 'info' });
        return;
      }
      lidasDaNota.set(compra.id, lida.campos || {});
      aviso('A IA leu a nota. Confira cada campo.', { tipo: 'info' });
      ctx.atualizar();
    },
    'guardar-nota': async (form, evento, v) => {
      const erro = form.querySelector('[data-erro]');
      const escolhido = escolhidos.get(chaveNota);
      const arquivo = (escolhido && escolhido.id) || (compra.nota && compra.nota.arquivo) || null;
      // Quem não vê preços não recebe o valor guardado no campo; deixar em branco mantém o valor da nota que já existe.
      const manterValor = !precos && !limpo(v.valorNota) && compra.nota && Number.isSafeInteger(compra.nota.valor) ? compra.nota.valor : null;
      const valorDaNota = manterValor ?? (v.valorNota ? lerDinheiro(v.valorNota) : null);
      if (!arquivo || !limpo(v.numero) || !/^\d{4}-\d{2}-\d{2}$/.test(v.dataNota || '') || !Number.isInteger(valorDaNota) || valorDaNota <= 0) {
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      if (!(await exigir(ctx, 'anexarNota'))) return;
      const notaNova = { numero: limpo(v.numero, 40), cnpj: limpo(v.cnpj, 30), data: v.dataNota, valor: valorDaNota, arquivo };
      await dados.alterar('compras', compra.id, { nota: notaNova, situacaoFiscal: v.outroNome === true ? 'nota-outro-nome' : 'com-nota' });
      escolhidos.delete(chaveNota);
      lidasDaNota.delete(compra.id);
      await sessao.registrar(ctx.obraId, 'anexou a nota', `compras/${compra.id}`);
      aviso(v.outroNome === true ? 'Nota guardada. Ela continua como pendência: saiu em outro nome.' : 'Nota guardada. A compra está com nota.', { tipo: 'ok' });
    },
    'mudar-fiscal': async (form, evento, v) => {
      if (!(await exigir(ctx, 'anexarNota'))) return;
      const atual = await dados.ler('compras', compra.id);
      const situacao = Object.hasOwn(NOME_FISCAL, v.situacao) ? v.situacao : 'sem-nota';
      if (situacao === 'com-nota' && !(atual.nota && atual.nota.arquivo)) {
        aviso('Para ficar "com nota", anexe a foto e os dados da nota.', { tipo: 'erro' });
        return;
      }
      await dados.alterar('compras', compra.id, { situacaoFiscal: situacao });
      await sessao.registrar(ctx.obraId, `marcou a compra: ${NOME_FISCAL[situacao]}`, `compras/${compra.id}`);
      aviso('Situação da nota mudou.', { tipo: 'ok' });
    },
    'foto-devolucao': async () => {
      await escolherEGuardar(chaveDevolucao, { aceita: 'image/*', camera: true }, 'Foto', ctx.raiz.querySelector('[data-devolucao-escolhida]'));
    },
    'registrar-devolucao': async (form, evento, v) => {
      const erro = form.querySelector('[data-erro]');
      const foto = escolhidos.get(chaveDevolucao);
      const valor = v.valorDevolvido ? lerDinheiro(v.valorDevolvido) : 0;
      if (!limpo(v.motivo) || !foto || valor === null || valor < 0 || valor > (Number(compra.valor) || 0)) {
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      if (!(await exigir(ctx, 'registrarCompra'))) return;
      await dados.alterar('compras', compra.id, { devolucao: { motivo: limpo(v.motivo, 300), foto: foto.id, valor } });
      escolhidos.delete(chaveDevolucao);
      await sessao.registrar(ctx.obraId, 'registrou troca ou devolução', `compras/${compra.id}`);
      aviso('Troca ou devolução registrada.', { tipo: 'ok' });
    },
  });

  const diferencas = (compra.recebimento && compra.recebimento.diferencas) || [];
  const situacao = compra.situacaoFiscal || 'sem-nota';
  return html`<div class="pilha compras" data-compra="${compra.id}" data-fiscal="${fiscal ? situacao : ''}">
    ${cartao({
    titulo: verLoja ? (compra.lojaNome || 'Loja não informada') : 'Compra',
    sub: `${dataNaTela(compra.data)} · ${compra.tipo === 'servico' ? 'serviço' : 'material'}${compra.quemNome && precos ? ` · registrada por ${compra.quemNome}` : ''}`,
    selos: [fiscal ? etiquetaFiscal(situacao) : '', compra.recebimento ? etiqueta(diferencas.length ? 'chegou diferente' : 'chegou', diferencas.length ? 'alerta' : 'ok') : (compra.tipo !== 'servico' ? etiqueta('a chegar', 'neutro') : '')],
    conteudo: html`${(compra.itens || []).length ? html`<ul class="compras-linhas">${compra.itens.map((l) => html`<li class="compras-linha">${figuraDoMaterial(l)}<span class="cresce">${textoDaLinha(l)}</span>${precos && l.valor ? html`<span class="dinheiro">${dinheiro(l.valor)}</span>` : ''}</li>`)}</ul>` : html`<p class="mudo">Compra sem itens da lista.</p>`}
      ${precos ? linhaValor('Valor pago', html`<span class="dinheiro" data-valor>${dinheiro(Number(compra.valor) || 0)}</span>`) : ''}
      ${precos && compra.devolucao && compra.devolucao.valor ? linhaValor('Devolvido', html`<span class="dinheiro">${dinheiro(compra.devolucao.valor)}</span>`) : ''}
      ${precos && compra.devolucao && compra.devolucao.valor ? linhaValor('Valor que fica', html`<span class="dinheiro">${dinheiro(valorLiquidoDaCompra(compra))}</span>`) : ''}`,
  })}
    ${acima.length ? html`<div class="pilha-p" data-acima-do-preco>${acima.map((a) => nota({ tipo: 'alerta', titulo: 'Comprado acima do preço de mercado.', texto: textoDoAcima(a, a.unidade, exemplo) }))}</div>` : ''}
    ${fiscal && PENDENCIA_FISCAL.includes(situacao) ? html`<div class="pilha-p" data-pendencia-fiscal>${nota({ tipo: 'alerta', titulo: 'Pendência fiscal.', texto: situacao === 'sem-nota' ? 'Compra sem nota. Anexe a foto e os dados da nota.' : 'A nota saiu em outro nome. Ela continua como pendência para o contador.' })}
      ${veListaDeCompras(ctx) ? botao({ rotulo: 'Ver as pendências fiscais da obra', acao: 'ver-pendencias', tipo: 'texto', icone: 'lista' }) : ''}</div>` : ''}
    ${diferencas.length ? html`<div data-diferenca>${nota({ tipo: 'alerta', titulo: 'Chegou diferente do comprado.', texto: diferencas.map((x) => `${x.descricao}: comprado ${numero(x.comprada)}, chegou ${numero(x.chegou)}`).join('; ') })}</div>` : ''}
    ${ctx.pode('registrarCompra') || ctx.pode('anexarNota') ? cartaoDaNota(ctx, notaEm) : ''}
    ${fiscal ? secao('Nota', html`<div class="pilha">
      ${compra.nota ? html`<div class="pilha-p" data-nota>
        ${linhaValor('Número', compra.nota.numero || '—')}
        ${compra.nota.cnpj ? linhaValor('CNPJ da loja', compra.nota.cnpj) : ''}
        ${linhaValor('Data', dataNaTela(compra.nota.data))}
        ${precos ? linhaValor('Valor da nota', dinheiro(Number(compra.nota.valor) || 0)) : ''}
        ${fotoDaNota}
      </div>` : ''}
      ${ctx.pode('anexarNota') ? html`<form data-acao="guardar-nota" class="pilha-p" novalidate>
        <div class="pilha-p">${botao({ rotulo: compra.nota ? 'Trocar a foto da nota' : 'Foto ou PDF da nota', acao: 'escolher-nota', icone: 'camera', tipo: 'secundario', largo: true })}<p class="mudo pequeno" data-nota-escolhida>${escolhidos.get(chaveNota) ? `Nota: ${escolhidos.get(chaveNota).nome}` : 'Aceita foto da galeria e PDF.'}</p></div>
        ${podeLerComIA ? html`<div class="pilha-p" data-ler-nota-com-ia>${botao({ rotulo: 'Ler a nota com a IA', acao: 'ler-nota-com-ia', icone: 'documento', largo: true })}<div data-ia-pensando-nota></div>${linhaDePrivacidade()}</div>` : ''}
        ${lida ? html`<p class="mudo pequeno" data-nota-pela-ia>Os campos marcados foram lidos pela IA ${marcaLidoPelaIA()}</p>` : ''}
        ${campo({ nome: 'numero', rotulo: 'Número da nota', valor: compra.nota ? compra.nota.numero : (lida && lida.numero) || '', maximo: 40 })}${pelaIA('numero')}
        ${campo({ nome: 'cnpj', rotulo: 'CNPJ da loja', modo: 'numeric', valor: compra.nota ? compra.nota.cnpj : (lida && lida.cnpj) || '', maximo: 30 })}${pelaIA('cnpj')}
        <div class="grade-2">
          <div>${campo({ tipo: 'date', nome: 'dataNota', rotulo: 'Data da nota', valor: compra.nota ? compra.nota.data : (lida && lida.data) || compra.data })}${pelaIA('data')}</div>
          <div>${campo({ nome: 'valorNota', rotulo: 'Valor da nota (R$)', modo: 'decimal', valor: precos ? valorEmTexto(compra.nota ? compra.nota.valor : ((lida && lida.valor) || Number(compra.valor) || 0)) : '', exemplo: '0,00' })}${precos ? pelaIA('valor') : ''}</div>
        </div>
        ${campo({ tipo: 'checkbox', nome: 'outroNome', rotulo: 'A nota saiu em outro nome', marcado: situacao === 'nota-outro-nome' })}
        <p class="campo-erro" data-erro hidden>Escolha a foto da nota e preencha número, data e valor.</p>
        ${botao({ rotulo: 'Guardar a nota', envia: true, largo: true })}
      </form>
      <form data-acao="mudar-fiscal" class="pilha-p" novalidate>
        ${campo({ tipo: 'select', nome: 'situacao', rotulo: 'Situação da nota', valor: situacao, opcoes: Object.entries(NOME_FISCAL).map(([valor, rotulo]) => ({ valor, rotulo })) })}
        ${botao({ rotulo: 'Mudar a situação', envia: true, tipo: 'secundario', largo: true })}
      </form>` : ''}
    </div>`) : ''}
    ${secao('Chegada', compra.recebimento
    ? html`<div class="pilha-p" data-chegada>
        <p>Chegou em <strong>${dataHora(compra.recebimento.quando)}</strong>${compra.recebimento.porNome ? html`, recebido por <strong>${compra.recebimento.porNome}</strong>` : ''}.</p>
        ${typeof compra.recebimento.observacao === 'string' && compra.recebimento.observacao ? html`<p data-observacao-da-chegada>Observação: ${compra.recebimento.observacao}</p>` : ''}
        ${fotoDaChegada}
      </div>`
    : (ctx.pode('confirmarChegada') && compra.tipo !== 'servico'
      ? botao({ rotulo: 'Confirmar a chegada com foto', href: `#${rota(ctx, 'chegada', compra.id)}`, icone: 'camera', largo: true })
      : html`<p class="mudo">${compra.tipo === 'servico' ? 'Serviço: não tem chegada de material.' : 'Ainda não chegou.'}</p>`))}
    ${precos || ctx.pode('registrarCompra') ? secao('Troca ou devolução', compra.devolucao
    ? html`<div class="pilha-p" data-devolucao><p>${compra.devolucao.motivo}</p>${precos && compra.devolucao.valor ? html`<p>Valor devolvido: <strong class="dinheiro">${dinheiro(compra.devolucao.valor)}</strong> (abate o custo real)</p>` : ''}${fotoDaDevolucao}</div>`
    : (ctx.pode('registrarCompra')
      ? html`<form data-acao="registrar-devolucao" class="pilha-p" novalidate>
          <p class="mudo pequeno">Material errado ou com defeito: registre a troca ou a devolução, com foto e, se houve, o valor devolvido.</p>
          ${campoComVoz({ nome: 'motivo', rotulo: 'O que aconteceu', maximo: 300 })}
          ${campo({ nome: 'valorDevolvido', rotulo: 'Valor devolvido (R$), se houve', modo: 'decimal', exemplo: '0,00' })}
          <div class="pilha-p">${botao({ rotulo: 'Tirar a foto', acao: 'foto-devolucao', icone: 'camera', tipo: 'secundario', largo: true })}<p class="mudo pequeno" data-devolucao-escolhida>${escolhidos.get(chaveDevolucao) ? `Foto: ${escolhidos.get(chaveDevolucao).nome}` : 'Sem a foto, a troca ou devolução não é registrada.'}</p></div>
          <p class="campo-erro" data-erro hidden>Diga o que aconteceu, tire a foto e confira o valor (no máximo o valor pago).</p>
          ${botao({ rotulo: 'Registrar troca ou devolução', envia: true, tipo: 'secundario', largo: true })}
        </form>`
      : html`<p class="mudo">Sem troca nem devolução.</p>`)) : ''}
  </div>`;
}

// ───────────────────────── chegada do material ─────────────────────────

async function renderChegada(ctx, _obra, compraId) {
  if (!ctx.pode('confirmarChegada')) return semAcesso(ctx, 'Quem confirma a chegada é quem recebe o material.');
  const compra = await lerDaMesmaObra('compras', compraId, ctx.obraId);
  if (!compra) return naoAchado(ctx, 'Compra não encontrada');
  ctx.titulo('Chegou o material?');
  const voltar = botao({ rotulo: 'Ver a compra', href: `#${rota(ctx, 'compra', compra.id)}`, tipo: 'secundario', largo: true });
  if (compra.recebimento) {
    return html`<div class="pilha compras">${nota({ tipo: 'ok', texto: `Chegada já confirmada em ${dataHora(compra.recebimento.quando)}.` })}${voltar}</div>`;
  }
  const linhas = compra.itens || [];
  const chave = `${compra.id}:chegada`;
  // A nota costuma vir junto com o material: quem tem "ver o cartão da nota" confere em nome de quem ela devia vir.
  const notaEm = ctx.pode('verCartaoNota') ? await notaEmDaObra(ctx.obra, ctx) : null;
  if (notaEm) ctx.acoes({ 'copiar-nota': acaoCopiarNota(notaEm) });

  ctx.acoes({
    'foto-chegada': async () => {
      await escolherEGuardar(chave, { aceita: 'image/*', camera: true }, 'Foto', ctx.raiz.querySelector('[data-foto-escolhida]'));
    },
    'confirmar-chegada': async (form, evento, v) => {
      const erro = form.querySelector('[data-erro]');
      const foto = escolhidos.get(chave);
      const chegou = linhas.map((l, i) => lerQuantidade(v[`chegou-${i}`]));
      if (!foto || chegou.some((q) => q === null || q < 0)) {
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      if (!(await exigir(ctx, 'confirmarChegada'))) return;
      const atual = await dados.ler('compras', compra.id);
      if (!atual || atual.recebimento) {
        aviso('A chegada desta compra já foi confirmada.', { tipo: 'info' });
        return;
      }
      const instante = tempo.agora();
      const quem = quemAge(ctx);
      const diferencas = linhas
        .map((l, i) => ({ indice: i, descricao: l.descricao || l.codigo || 'item', comprada: Number(l.quantidade) || 0, chegou: chegou[i] }))
        .filter((x) => Math.abs(x.comprada - x.chegou) > 1e-9);
      // Observação da chegada (opcional, texto livre, também pelo microfone): só entra quando a pessoa escreveu.
      const observacao = limpo(v.observacao, 300);
      const recebimento = { por: quem.id, porNome: quem.nome, foto: foto.id, quando: instante, diferencas, ...(observacao ? { observacao } : {}) };
      const pares = [{ colecao: 'compras', doc: { ...atual, recebimento } }];
      if (atual.cotacao) {
        const cotacao = await dados.ler('cotacoes', atual.cotacao);
        if (cotacao && vale(cotacao)) {
          // Os pedidos passam a "chegou" quando todas as compras da cotação chegaram.
          const compras = await dados.listar('compras', { obra: ctx.obraId, onde: { cotacao: cotacao.id } });
          const faltam = compras.filter((c) => vale(c) && c.id !== atual.id && !c.recebimento && c.tipo !== 'servico');
          if (!faltam.length) {
            for (const p of aposChegada(cotacao, await dados.listar('pedidos', { obra: ctx.obraId }), { agora: instante })) pares.push({ colecao: 'pedidos', doc: p });
          }
        }
      }
      await dados.gravarVarios(pares);
      escolhidos.delete(chave);
      await sessao.registrar(ctx.obraId, diferencas.length ? 'confirmou a chegada, com diferença' : 'confirmou a chegada', `compras/${compra.id}`);
      aviso(diferencas.length ? 'Chegada confirmada. A diferença ficou como pendência para quem comprou.' : 'Chegada confirmada.', { tipo: diferencas.length ? 'info' : 'ok' });
      ctx.ir(rota(ctx, 'compra', compra.id));
    },
  });

  return html`<div class="pilha compras" data-chegada-form>
    ${nota({ tipo: 'info', texto: 'Confira a quantidade de cada item e tire a foto do material que chegou.' })}
    ${notaEm ? html`<div data-nota-em-chegada>${secao('A nota veio em nome de quem?', cartaoDaNota(ctx, notaEm))}</div>` : ''}
    <form data-acao="confirmar-chegada" class="pilha" novalidate>
      ${linhas.length ? linhas.map((l, i) => campo({ nome: `chegou-${i}`, rotulo: `${l.descricao || l.codigo || 'item'}: chegou quanto? (comprado ${numero(Number(l.quantidade) || 0)} ${l.unidade || ''})`, modo: 'decimal', valor: quantidadeEmTexto(Number(l.quantidade) || 0) })) : html`<p class="mudo">Compra sem itens da lista: confirme com a foto.</p>`}
      <div class="pilha-p">${botao({ rotulo: 'Tirar a foto do material', acao: 'foto-chegada', icone: 'camera', tipo: 'secundario', largo: true })}<p class="mudo pequeno" data-foto-escolhida>${escolhidos.get(chave) ? `Foto: ${escolhidos.get(chave).nome}` : 'Sem a foto, a chegada não é confirmada.'}</p></div>
      ${campoComVoz({ tipo: 'textarea', nome: 'observacao', rotulo: 'Observação (opcional)', linhas: 2, maximo: 300, exemplo: 'Ex.: dois sacos rasgados' })}
      <p class="campo-erro" data-erro hidden>Tire a foto e confira as quantidades.</p>
      ${botao({ rotulo: 'Confirmar a chegada', envia: true, largo: true, icone: 'certo' })}
    </form>
    ${voltar}
  </div>`;
}

// ───────────────────────── lista de compras ─────────────────────────

const filtros = new Map();
const FILTRO_SITUACAO = Object.freeze([
  { valor: 'todas', rotulo: 'Todas' }, { valor: 'a-chegar', rotulo: 'A chegar' }, { valor: 'chegou', rotulo: 'Chegou' },
  { valor: 'diferenca', rotulo: 'Chegou diferente' }, { valor: 'devolucao', rotulo: 'Com troca ou devolução' },
]);
const FILTRO_NOTA = Object.freeze([
  { valor: 'todas', rotulo: 'Todas' }, { valor: 'com-nota', rotulo: 'Com nota' }, { valor: 'sem-nota', rotulo: 'Sem nota' },
  { valor: 'nota-outro-nome', rotulo: 'Nota em outro nome' }, { valor: 'pendencia', rotulo: 'Pendência fiscal' },
]);

function passaNoFiltro(compra, f) {
  const fiscal = compra.situacaoFiscal || 'sem-nota';
  const diferenca = Boolean(compra.recebimento && (compra.recebimento.diferencas || []).length);
  if (f.situacao === 'a-chegar' && (compra.recebimento || compra.tipo === 'servico')) return false;
  if (f.situacao === 'chegou' && !compra.recebimento) return false;
  if (f.situacao === 'diferenca' && !diferenca) return false;
  if (f.situacao === 'devolucao' && !compra.devolucao) return false;
  if (f.nota === 'pendencia') return PENDENCIA_FISCAL.includes(fiscal);
  if (f.nota !== 'todas' && fiscal !== f.nota) return false;
  return true;
}

async function renderListaDeCompras(ctx) {
  ctx.observar(['compras']);
  if (!veListaDeCompras(ctx)) return semAcesso(ctx, 'A lista de compras é de quem compra e de quem recebe o material.');
  const f = filtros.get(ctx.obraId) || { situacao: 'todas', nota: 'todas' };
  const { compras } = await lerDaObra(ctx.obraId, ['compras']);
  const precos = ctx.pode('verPrecos');
  const verLoja = ctx.pode('verLoja');
  const fiscal = precos || ctx.pode('registrarCompra') || ctx.pode('anexarNota');
  const todas = compras.filter(vale).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')) || String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
  const vistas = todas.filter((c) => passaNoFiltro(c, f));
  const pendencias = todas.filter((c) => PENDENCIA_FISCAL.includes(c.situacaoFiscal || 'sem-nota')).length;

  ctx.acoes({
    filtrar: (el) => {
      const form = el.closest('form');
      filtros.set(ctx.obraId, { situacao: form.elements.situacao.value, nota: fiscal ? form.elements.nota.value : 'todas' });
      return ctx.atualizar();
    },
  });

  const linhas = vistas.map((c) => {
    const diferenca = Boolean(c.recebimento && (c.recebimento.diferencas || []).length);
    const selos = [];
    if (fiscal) selos.push(etiquetaFiscal(c.situacaoFiscal || 'sem-nota'));
    if (c.tipo !== 'servico') selos.push(c.recebimento ? etiqueta(diferenca ? 'chegou diferente' : 'chegou', diferenca ? 'alerta' : 'ok') : etiqueta('a chegar', 'neutro'));
    if (c.devolucao) selos.push(etiqueta('troca ou devolução', 'alerta'));
    return {
      titulo: verLoja ? (c.lojaNome || 'Loja não informada') : resumoDasLinhas(c.itens),
      sub: [dataNaTela(c.data), c.tipo === 'servico' ? 'serviço' : 'material', verLoja ? resumoDasLinhas(c.itens) : ''].filter(Boolean).join(' · '),
      lado: precos ? html`<span class="dinheiro">${dinheiro(valorLiquidoDaCompra(c))}</span>` : '',
      selos,
      href: `#${rota(ctx, 'compra', c.id)}`,
    };
  });

  return html`<div class="pilha compras" data-lista-de-compras>
    ${abasDeCompras(ctx, 'compras')}
    ${ctx.pode('registrarCompra') ? html`<div class="acoes-lado">${botao({ rotulo: 'Comprei', href: `#${rota(ctx, 'comprei')}`, icone: 'caminhao' })}</div>` : ''}
    ${precos ? cartao({
    titulo: 'Compras da obra',
    conteudo: html`${linhaValor('Total comprado (sem devoluções)', html`<span class="dinheiro" data-total-comprado>${dinheiro(somar(todas.map(valorLiquidoDaCompra)))}</span>`)}
        ${linhaValor('Pendências fiscais', html`<span data-pendencias>${numero(pendencias, 0)}</span>`)}`,
  }) : ''}
    <form class="grade-2 compras-filtros" data-filtros novalidate>
      <div data-mudou="filtrar">${campo({ tipo: 'select', nome: 'situacao', rotulo: 'Situação', valor: f.situacao, opcoes: FILTRO_SITUACAO })}</div>
      ${fiscal ? html`<div data-mudou="filtrar">${campo({ tipo: 'select', nome: 'nota', rotulo: 'Nota', valor: f.nota, opcoes: FILTRO_NOTA })}</div>` : ''}
    </form>
    ${linhas.length ? lista(linhas) : (todas.length ? html`<p class="mudo" data-lista-vazia>Nenhuma compra com esse filtro.</p>` : vazio({ icone: 'caminhao', titulo: 'Nenhuma compra registrada ainda', texto: 'Quando alguém comprar, a compra aparece aqui com a nota e a chegada do material.', pequeno: true, dados: { 'lista-vazia': '' }, acoes: ctx.pode('registrarCompra') ? botao({ rotulo: 'Comprei', href: `#${rota(ctx, 'comprei')}`, tipo: 'secundario', icone: 'notaFiscal' }) : botao({ rotulo: 'Ver os pedidos', href: `#${rota(ctx, 'compras')}`, tipo: 'secundario', icone: 'sacoDeCimento' }) }))}
  </div>`;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-comprei$/, titulo: 'Comprei', simulado: false, exemplo: false, render: renderComprei },
  { padrao: /^obra-([a-z0-9]+)-comprei-([a-z0-9]+)$/, titulo: 'Comprei', simulado: false, exemplo: false, render: renderComprei },
  { padrao: /^obra-([a-z0-9]+)-compra-([a-z0-9]+)$/, titulo: 'Compra', simulado: false, exemplo: 'obra', render: renderCompra },
  { padrao: /^obra-([a-z0-9]+)-chegada-([a-z0-9]+)$/, titulo: 'Chegada do material', simulado: false, exemplo: false, render: renderChegada },
  { padrao: /^obra-([a-z0-9]+)-lista-de-compras$/, titulo: 'Lista de compras', simulado: false, exemplo: false, render: renderListaDeCompras },
];
