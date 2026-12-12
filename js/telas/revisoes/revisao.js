// Uma revisão aberta. Cada situação tem a sua tela:
// - R00: a estimativa do app (ou a lista do pacote, com a origem de cada item), aprovada sozinha;
// - ajuste à mão: a mudança, sem número, que valeu na hora;
// - rascunho do próprio profissional: anexar o projeto, montar as mudanças (altera, inclui, retira, confirma) e
//   "Publicar". Nada muda no orçamento enquanto é rascunho;
// - publicada, para o titular (e o consultor com a permissão): o que entrou, saiu e mudou, com o impacto em reais,
//   os avisos antes do botão, "Aprovar" e "Recusar" (com motivo). Se a lista mudou desde a publicação, o impacto é
//   recalculado e mostrado de novo antes de valer;
// - o resto (aprovada, recusada, ou a revisão de outra pessoa): só leitura.
// Valores em reais só para quem vê preços. Sem preço de referência, a tela diz isso: nunca inventa valor.

import * as dados from '../../dados.js';
import {
  resumoDaRevisao, origemNaR00, itensIncluidosPorRevisao, projetoDaObra, viraProjetoDaObra, ehDeArquitetura,
} from '../../nucleo/revisoes.js';
import { TEXTO_DA_ORIGEM, ORIGEM_DA_PLANTA } from '../../nucleo/planta-quantidades.js';
import { lerQuantidade } from '../../nucleo/dinheiro.js';
import { vale, itemAtivo, porId, rotulo } from '../../nucleo/modelo.js';
import {
  html, cru, botao, cartao, lista, secao, nota, linhaValor, selo, etiqueta, aviso, perguntar, confirmar, folha, campo,
  dinheiro, data,
} from '../../ui.js';
import { seloDePreco, seloDaOrigem, nomeDaEtapa } from '../obra/comum.js';
import {
  publicar, aprovar, recusar, descartarRascunho, guardarMudanca, tirarMudanca, montarRascunho, marcarProjetoDaObra,
} from './acoes.js';
import { textoDoProjetoDaObra } from './projeto.js';
import { estadoDoEstudo, cartaoDoEstudo, ligarEstudo } from './estudo.js';
import { cartaoDoArquivo, infoDoProjeto, abrirOuBaixar, escolherEAnexar } from './arquivo.js';
import { folhaDoItem, podeEditar } from './itens.js';
import {
  lerDaObra, rotaDaObra, rotaDaRevisao, rotaDoItem, tituloDaRevisao, disciplinaDoItem,
  disciplinasDoAtuante, seloDaSituacao, seloDoSimulado, comSinal, medida, ehAutor, marcaDaLista, citadosMudaram,
  revisaoSemPreco, textoDoImpacto, SEM_PRECO,
  revisaoNaoEncontrada, semRevisoesParaOPapel, textoMudo, LINHAS_POR_VEZ,
} from './comum.js';
import { campoComVoz } from '../voz.js';

// Quantas linhas da R00 mostrar, por revisão (vale enquanto o app está aberto).
const linhasDaR00 = new Map();

function topo(revisao, sub) {
  return html`<header class="revisoes-topo" data-revisao="${revisao.id}" data-situacao-da-revisao="${revisao.situacao}">
    <h2 data-titulo-da-revisao>${tituloDaRevisao(revisao)}</h2>
    ${sub ? html`<p class="mudo">${sub}</p>` : ''}
    <div class="selos">${seloDaSituacao(revisao)}${seloDoSimulado(revisao)}</div>
  </header>`;
}

function voltarAsRevisoes(obraId) {
  return botao({ rotulo: 'Voltar para as revisões', href: `#${rotaDaObra(obraId, 'revisoes')}`, tipo: 'texto', icone: 'voltar' });
}

/** Uma mudança em texto: título (o item) e o que acontece com ele. */
function linhaDaMudanca(m, mapaDeItens) {
  const atual = m.item ? mapaDeItens.get(m.item) : null;
  const de = m.de || {};
  const para = m.para || {};
  const unidadeDe = de.unidade ?? atual?.unidade ?? '';
  const nome = de.descricao || atual?.descricao || para.descricao || 'Item';
  let sub;
  if (m.tipo === 'inclui') sub = `entra na lista: ${medida(para.quantidade, para.unidade)}`;
  else if (m.tipo === 'retira') sub = `sai da lista (eram ${medida(de.quantidade, unidadeDe)})`;
  else if (m.tipo === 'confirma') sub = `quantidade confirmada: ${medida(de.quantidade, unidadeDe)}`;
  else {
    const partes = [];
    if (Number(para.quantidade) !== Number(de.quantidade)) partes.push(`quantidade de ${medida(de.quantidade, unidadeDe)} para ${medida(para.quantidade, para.unidade ?? unidadeDe)}`);
    if ((para.descricao ?? de.descricao) !== de.descricao) partes.push(`produto: ${para.descricao}`);
    if ((para.codigo ?? de.codigo ?? '') !== (de.codigo ?? '')) partes.push(`código: ${para.codigo || 'sem código'}`);
    if ((para.unidade ?? unidadeDe) !== unidadeDe && Number(para.quantidade) === Number(de.quantidade)) partes.push(`unidade: ${para.unidade}`);
    sub = partes.join(' · ') || 'sem mudança';
  }
  return {
    titulo: m.tipo === 'inclui' ? (para.descricao || 'Item novo') : nome,
    sub,
    selos: etiqueta(rotulo('tipoDeMudanca', m.tipo) || m.tipo),
  };
}

// ───────────────────────── R00 ─────────────────────────

/** "hoje: confirmado por X" quando a origem de hoje não é a da R00 (senão, vazio). */
function textoDeHoje(dePartida, item) {
  const agora = { origem: item.origem === 'confirmado' ? 'confirmado' : 'estimado', confirmadoPor: item.confirmadoPor ?? null };
  if (agora.origem === dePartida.origem && (agora.origem !== 'confirmado' || agora.confirmadoPor === dePartida.confirmadoPor)) return '';
  if (agora.origem === 'confirmado') return `hoje: ${agora.confirmadoPor ? `confirmado por ${agora.confirmadoPor}` : 'confirmado'}`;
  return 'hoje: estimado';
}

async function telaDaR00(ctx, { obra, revisao, lido, vePrecos }) {
  const planta = await blocoDaPlantaAnexada(obra, revisao);
  const doPacote = obra.pacote === true || revisao.autorNome === 'projeto';
  const quantos = linhasDaR00.get(revisao.id) || LINHAS_POR_VEZ;
  const { mapaDeItens } = lido;
  let linhas;
  if (doPacote || !(revisao.mudancas || []).length) {
    // A lista do pacote: os itens da disciplina, menos os que entraram por revisão, com a origem que trouxeram
    // (e a de hoje ao lado, quando uma revisão mudou).
    const incluidos = itensIncluidosPorRevisao(lido.revisoes, revisao.disciplina);
    linhas = lido.itens.filter((i) => disciplinaDoItem(i) === revisao.disciplina && !incluidos.has(i.id)).map((item) => {
      const destino = rotaDoItem(obra.id, item.id);
      const dePartida = origemNaR00(item);
      return {
        titulo: item.descricao || item.codigo || 'Item sem nome',
        sub: [medida(item.quantidade, item.unidade), textoDeHoje(dePartida, item), itemAtivo(item) ? '' : 'retirado depois'].filter(Boolean).join(' · '),
        selos: seloDaOrigem(dePartida),
        href: destino ? `#${destino}` : undefined,
      };
    });
  } else {
    // A estimativa: todos os itens entraram como "estimado"; a origem de hoje vem ao lado.
    const deEstimativa = { origem: 'estimado', confirmadoPor: null };
    linhas = revisao.mudancas.map((m) => {
      const item = mapaDeItens.get(m.item);
      const para = m.para || {};
      const hoje = item && Number(item.quantidade) !== Number(para.quantidade) ? ` · hoje: ${medida(item.quantidade, item.unidade)}` : '';
      const origemHoje = item ? textoDeHoje(deEstimativa, item) : '';
      const destino = item ? rotaDoItem(obra.id, item.id) : null;
      return {
        titulo: para.descricao || 'Item',
        sub: `na estimativa: ${medida(para.quantidade, para.unidade)}${hoje}${origemHoje ? ` · ${origemHoje}` : ''}${item && !itemAtivo(item) ? ' · retirado depois' : ''}`,
        selos: item ? seloDaOrigem(deEstimativa) : etiqueta('fora da lista'),
        href: destino ? `#${destino}` : undefined,
      };
    });
  }
  const daDisciplina = lido.itens.filter((i) => disciplinaDoItem(i) === revisao.disciplina && itemAtivo(i));
  const confirmados = daDisciplina.filter((i) => i.origem === 'confirmado').length;
  const faltam = Math.max(0, linhas.length - quantos);
  ctx.mostrar(html`<div class="pilha revisoes" data-tela-da-revisao="r00">
    ${topo(revisao, doPacote ? 'Lista do pacote (projeto), aprovada sozinha' : 'Estimativa do app, aprovada sozinha')}
    ${nota({ tipo: 'info', texto: doPacote
    ? 'A R00 desta disciplina é a lista que veio do pacote, com a origem que cada item trouxe.'
    : 'A R00 é o ponto de partida da disciplina: todos os itens entraram como "estimado".' })}
    ${cartao({
    titulo: `${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}`,
    sub: `Hoje: ${confirmados} confirmados e ${daDisciplina.length - confirmados} estimados nesta disciplina`,
    selos: vePrecos && !doPacote && revisao.impacto ? seloDePreco(obra) : undefined,
    conteudo: html`${vePrecos && !doPacote && revisao.impacto ? linhaValor('Valor da disciplina na estimativa', dinheiro(revisao.impacto)) : ''}
      <div data-linhas-da-r00="${linhas.length}">${linhas.length ? lista(linhas.slice(0, quantos)) : html`<p class="mudo">Nenhum item.</p>`}</div>
      ${faltam > 0 ? botao({ rotulo: `Mostrar mais (${faltam} ${faltam === 1 ? 'item' : 'itens'})`, acao: 'mais', tipo: 'secundario', largo: true }) : ''}`,
  })}
    ${planta}
    ${voltarAsRevisoes(obra.id)}
  </div>`);
  ctx.acoes({
    'abrir-arquivo': () => abrirOuBaixar(revisao),
    mais: () => {
      linhasDaR00.set(revisao.id, quantos + LINHAS_POR_VEZ);
      ctx.atualizar();
    },
  });
}

// ───────────────────────── ajuste à mão ─────────────────────────

/** A planta anexada no levantamento (js/telas/levantamento.js): guardada no arquivo da R00 ou do ajuste. */
async function blocoDaPlantaAnexada(obra, revisao) {
  if (!revisao.arquivo) return '';
  const info = await infoDoProjeto(revisao.arquivo);
  return html`<div data-planta-anexada>${cartaoDoArquivo({ obraId: obra.id, revisao, info, podeTrocar: false })}</div>`;
}

async function telaDoAjuste(ctx, { obra, revisao, lido, vePrecos }) {
  const planta = await blocoDaPlantaAnexada(obra, revisao);
  const linhas = (revisao.mudancas || []).map((m) => {
    const l = linhaDaMudanca(m, lido.mapaDeItens);
    const destino = m.item ? rotaDoItem(obra.id, m.item) : null;
    return { ...l, href: destino && lido.mapaDeItens.has(m.item) ? `#${destino}` : undefined };
  });
  const pelaPlanta = revisao.origem === ORIGEM_DA_PLANTA || revisao.origem === 'levantamento';
  const textoDaOrigem = revisao.origem === 'levantamento'
    ? `pela planta ${revisao.planta && revisao.planta.nome ? revisao.planta.nome : 'anexada'}`
    : TEXTO_DA_ORIGEM;
  const opcao = revisao.origem === ORIGEM_DA_PLANTA && revisao.planta && revisao.planta.opcao ? ` (opção ${revisao.planta.opcao})` : '';
  ctx.mostrar(html`<div class="pilha revisoes" data-tela-da-revisao="ajuste" data-origem-do-ajuste="${pelaPlanta ? 'planta' : 'mao'}">
    ${topo(revisao, `${pelaPlanta ? `Ajuste ${textoDaOrigem}` : 'Ajuste à mão'} · ${revisao.autorNome || 'Sem nome'} · ${data(revisao.decididaEm || revisao.criadoEm)}`)}
    ${nota({ tipo: 'info', texto: pelaPlanta
    ? `Ajuste ${textoDaOrigem}${opcao}: valeu na hora, não ocupa número de revisão e os itens continuam "estimado".`
    : 'Ajuste à mão: valeu na hora, não ocupa número de revisão e o item continua "estimado".' })}
    ${cartao({
    titulo: 'O que mudou',
    selos: vePrecos ? seloDePreco(obra) : undefined,
    conteudo: html`${lista(linhas)}${vePrecos ? linhaValor('Impacto', html`<span data-impacto>${textoDoImpacto(revisao, lido.mapaDeItens, lido.contexto)}</span>`) : ''}`,
  })}
    ${planta}
    ${voltarAsRevisoes(obra.id)}
  </div>`);
  ctx.acoes({ 'abrir-arquivo': () => abrirOuBaixar(revisao) });
}

// ───────────────────────── rascunho do profissional ─────────────────────────

function folhaDeIncluir(ctx, { obra, revisao, lido }) {
  const mapaDeLocais = porId(lido.locais || []);
  const etapas = (lido.etapas || []).filter(vale);
  const f = folha({
    titulo: 'Incluir item novo',
    conteudo: html`<form data-acao="incluir-item" class="pilha" novalidate data-folha-incluir>
      ${campoComVoz({ rotulo: 'Nome do item', nome: 'descricao', obrigatorio: true, maximo: 200, exemplo: 'Viga de concreto 15x30' })}
      <div class="revisoes-dupla">
        ${campo({ rotulo: 'Quantidade', nome: 'quantidade', modo: 'decimal', obrigatorio: true, exemplo: '12,5' })}
        ${campo({ rotulo: 'Unidade', nome: 'unidade', obrigatorio: true, maximo: 20, exemplo: 'un' })}
      </div>
      ${campo({ rotulo: 'Código (se tiver)', nome: 'codigo', maximo: 40, dica: 'Com o código da tabela, o item já entra com o preço de referência.' })}
      ${campo({ rotulo: 'Tipo', nome: 'categoria', tipo: 'select', valor: 'material', opcoes: [{ valor: 'material', rotulo: 'material' }, { valor: 'mao-de-obra', rotulo: 'mão de obra' }] })}
      ${etapas.length ? campo({ rotulo: 'Etapa', nome: 'etapa', tipo: 'select', valor: '', opcoes: [{ valor: '', rotulo: 'Sem etapa' }, ...etapas.map((e) => ({ valor: e.id, rotulo: nomeDaEtapa(e, mapaDeLocais) }))] }) : ''}
      <div class="folha-acoes">
        ${botao({ rotulo: 'Incluir na revisão', envia: true, largo: true })}
        ${botao({ rotulo: 'Voltar', acao: 'fechar-folha', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      'incluir-item': async (form, evento, valores) => {
        const quantidade = lerQuantidade(valores.quantidade);
        if (quantidade === null || quantidade <= 0) {
          aviso('Escreva a quantidade só com números. Exemplo: 12,5', { tipo: 'erro' });
          return;
        }
        const r = await guardarMudanca({
          obra, revisaoId: revisao.id, tipo: 'inclui', etapa: valores.etapa || null,
          para: { descricao: valores.descricao, unidade: valores.unidade, quantidade, codigo: valores.codigo, categoria: valores.categoria },
        });
        if (!r.ok) {
          aviso(r.texto, { tipo: 'erro' });
          return;
        }
        f.fechar(true);
        aviso('Item novo incluído no rascunho.', { tipo: 'ok' });
        ctx.atualizar();
      },
    },
  });
}

/** No rascunho: arquitetura vira o projeto da obra sozinha; nas outras disciplinas, o profissional marca. */
function blocoDoProjetoDaObra(revisao) {
  if (ehDeArquitetura(revisao.disciplina)) {
    return html`<div data-projeto-da-obra-no-rascunho="arquitetura">${textoMudo('Aprovada com o arquivo, esta revisão de arquitetura vira o projeto da obra.')}</div>`;
  }
  return html`<div data-projeto-da-obra-no-rascunho="marcar">
    <label class="revisoes-marca">
      <input type="checkbox" data-mudou="marcar-projeto"${revisao.projetoDaObra === true ? cru(' checked') : ''}>
      <span>Este é o projeto da obra</span>
    </label>
    ${textoMudo('Marque quando este arquivo for o projeto que a obra vai seguir. Aprovado com o arquivo, ele aparece em Projetos e no Resumo.')}
  </div>`;
}

async function telaDoRascunho(ctx, { obra, revisao, lido, vePrecos }) {
  const info = await infoDoProjeto(revisao.arquivo);
  const mudancas = revisao.mudancas || [];
  const linhas = mudancas.map((m, posicao) => ({
    ...linhaDaMudanca(m, lido.mapaDeItens),
    acao: 'mudanca',
    dados: { posicao, item: m.item || '' },
  }));
  const resumo = vePrecos && mudancas.length ? resumoDaRevisao(revisao, lido.itens, lido.contexto) : null;
  const semPreco = resumo ? [...resumo.entrou, ...resumo.saiu, ...resumo.mudou].filter((l) => l.valor === null).length : 0;
  ctx.mostrar(html`<div class="pilha revisoes" data-tela-da-revisao="rascunho">
    ${topo(revisao, `Rascunho de ${revisao.autorNome || 'Sem nome'}`)}
    ${nota({ tipo: 'info', texto: 'Enquanto é rascunho, nada muda no orçamento. Ao publicar, o titular vê o que entrou, saiu e mudou, e aprova ou recusa.' })}
    ${cartaoDoArquivo({ obraId: obra.id, revisao, info, podeTrocar: true })}
    ${blocoDoProjetoDaObra(revisao)}
    <div data-leitura-do-projeto>${cartao({
    titulo: 'Leitura do projeto pelo app',
    selos: [selo('simulacao'), etiqueta('em breve')],
    conteudo: textoMudo('O app ainda não lê o projeto sozinho. Monte a revisão à mão: escolha os itens da lista e diga o que muda.'),
  })}</div>
    ${secao(`Mudanças (${mudancas.length})`, html`<div class="pilha-p" data-mudancas="${mudancas.length}">
      ${linhas.length ? lista(linhas) : html`<p class="mudo">Nenhuma mudança ainda.</p>`}
      <div class="acoes revisoes-acoes">
        ${botao({ rotulo: 'Escolher itens da lista', href: `#${rotaDaRevisao(obra.id, revisao.id, 'itens')}`, icone: 'lista', tipo: 'secundario', largo: true })}
        ${botao({ rotulo: 'Incluir item novo', acao: 'incluir', icone: 'mais', tipo: 'secundario', largo: true })}
      </div>
    </div>`)}
    ${resumo ? html`<div data-impacto-previsto>${cartao({
    titulo: 'Se o titular aprovar',
    selos: seloDePreco(obra) || undefined,
    conteudo: html`${linhaValor('Impacto no orçamento', textoDoImpacto(revisao, lido.mapaDeItens, lido.contexto, resumo.impacto))}
      ${semPreco ? textoMudo(`${semPreco} ${semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ${semPreco === 1 ? 'ficou' : 'ficaram'} fora da conta.`) : ''}`,
  })}</div>` : ''}
    <div class="acoes">
      ${botao({ rotulo: 'Publicar', acao: 'publicar', icone: 'enviar', largo: true, desligado: !mudancas.length })}
    </div>
    ${textoMudo(mudancas.length ? 'Depois de publicada, a revisão não muda mais.' : 'Inclua ao menos uma mudança para publicar.')}
    ${botao({ rotulo: 'Descartar rascunho', acao: 'descartar', tipo: 'texto', icone: 'lixeira' })}
    ${voltarAsRevisoes(obra.id)}
  </div>`);

  ctx.acoes({
    anexar: async () => {
      if (await escolherEAnexar(obra, revisao.id)) ctx.atualizar();
    },
    'abrir-arquivo': () => abrirOuBaixar(revisao),
    'marcar-projeto': async (el) => {
      const r = await marcarProjetoDaObra({ obra, revisaoId: revisao.id, marcado: el.checked });
      if (!r.ok) {
        el.checked = !el.checked;
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      aviso(el.checked ? 'Aprovada com o arquivo, esta revisão vira o projeto da obra.' : 'Esta revisão não vira o projeto da obra.', { tipo: 'ok' });
    },
    incluir: () => folhaDeIncluir(ctx, { obra, revisao, lido }),
    mudanca: async (el) => {
      const posicao = Number(el.dataset.posicao);
      const m = mudancas[posicao];
      if (!m) return;
      if (m.tipo !== 'inclui') {
        const item = lido.mapaDeItens.get(m.item);
        if (item && itemAtivo(item)) {
          folhaDoItem(ctx, { obra, revisao, item, mudanca: m });
          return;
        }
      }
      const tirar = await confirmar({
        titulo: m.tipo === 'inclui' ? 'Item novo' : 'Mudança',
        texto: `${linhaDaMudanca(m, lido.mapaDeItens).titulo}: tirar esta mudança da revisão?`,
        sim: 'Tirar da revisão',
      });
      if (!tirar) return;
      const r = await tirarMudanca({ obra, revisaoId: revisao.id, itemId: m.tipo === 'inclui' ? null : m.item, posicao, descricao: m.para?.descricao ?? '' });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      aviso('Mudança tirada da revisão.', { tipo: 'ok' });
      ctx.atualizar();
    },
    publicar: async () => {
      const sim = await confirmar({
        titulo: `Publicar a ${tituloDaRevisao(revisao)}?`,
        texto: 'O titular vai ver o que entrou, saiu e mudou e decidir. Depois de publicada, a revisão não muda mais.',
        sim: 'Publicar',
      });
      if (!sim) return;
      const r = await publicar({ obra, revisaoId: revisao.id });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      aviso('Revisão publicada. Agora o titular decide.', { tipo: 'ok' });
      ctx.atualizar();
    },
    descartar: async () => {
      const sim = await confirmar({ titulo: 'Descartar o rascunho?', texto: 'As mudanças e o arquivo anexado saem deste aparelho.', sim: 'Descartar', perigo: true });
      if (!sim) return;
      const r = await descartarRascunho({ obra, revisaoId: revisao.id });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      aviso('Rascunho descartado.', { tipo: 'ok' });
      ctx.ir(rotaDaObra(obra.id, 'revisoes'));
    },
  });
}

// ───────────────────────── decisão do titular ─────────────────────────

/** Linhas do resumo (entrou, saiu, mudou) com o valor de cada uma para quem vê preço. */
function linhasDoResumo(linhas, vePrecos, texto) {
  return linhas.map((l) => {
    const semPreco = vePrecos && l.valor === null;
    return {
      titulo: l.descricao || 'Item',
      sub: texto(l),
      lado: vePrecos && l.valor !== null ? html`<span class="dinheiro">${comSinal(l.valor)}</span>` : '',
      selos: semPreco ? etiqueta('sem preço de referência') : '',
    };
  });
}

async function telaDaDecisao(ctx, { obra, revisao, lido, vePrecos }) {
  const { itens, revisoes, contexto, compras, pedidos, mapaDeItens } = lido;
  const info = await infoDoProjeto(revisao.arquivo);
  const resumo = resumoDaRevisao(revisao, itens, contexto, compras, pedidos);
  const marca = marcaDaLista(itens, revisoes, contexto);
  const mudouALista = citadosMudaram(revisao, mapaDeItens);
  const mudouOImpacto = resumo.impacto !== Math.round(Number(revisao.impacto) || 0);
  const recalculado = mudouALista || mudouOImpacto;
  const semPreco = [...resumo.entrou, ...resumo.saiu, ...resumo.mudou].filter((l) => l.valor === null).length;
  // Nada do que muda tem preço de referência: o impacto não é "R$ 0,00", é "sem preço de referência".
  const nadaComPreco = revisaoSemPreco(revisao, mapaDeItens, contexto);
  const impactoAgora = nadaComPreco ? SEM_PRECO : comSinal(resumo.impacto);
  const impactoNaPublicacao = nadaComPreco ? SEM_PRECO : comSinal(revisao.impacto);
  const exemplo = vePrecos ? seloDePreco(obra) : '';
  const estudo = revisao.tipo === 'projeto' ? await estadoDoEstudo(ctx, obra, revisoes) : null;

  const blocos = [];
  if (resumo.entrou.length) {
    blocos.push(html`<div data-entrou="${resumo.entrou.length}"><p class="rotulo">Entrou</p>${lista(linhasDoResumo(resumo.entrou, vePrecos, (l) => `entra: ${medida(l.quantidade, l.unidade)}`))}</div>`);
  }
  if (resumo.saiu.length) {
    blocos.push(html`<div data-saiu="${resumo.saiu.length}"><p class="rotulo">Saiu</p>${lista(linhasDoResumo(resumo.saiu, vePrecos, (l) => `sai: ${medida(l.quantidade, l.unidade)}`))}</div>`);
  }
  if (resumo.mudou.length) {
    blocos.push(html`<div data-mudou="${resumo.mudou.length}"><p class="rotulo">Mudou</p>${lista(linhasDoResumo(resumo.mudou, vePrecos, (l) => {
      const partes = [];
      if (Number(l.de.quantidade) !== Number(l.para.quantidade)) partes.push(`de ${medida(l.de.quantidade, l.de.unidade)} para ${medida(l.para.quantidade, l.para.unidade)}`);
      if (l.de.descricao !== l.para.descricao) partes.push(`antes: ${l.de.descricao}`);
      if ((l.de.codigo ?? '') !== (l.para.codigo ?? '')) partes.push(`código: ${l.para.codigo || 'sem código'}`);
      return partes.join(' · ') || 'sem mudança';
    }))}</div>`);
  }
  if (resumo.confirmou.length) {
    blocos.push(html`<div data-confirmou="${resumo.confirmou.length}"><p class="rotulo">Confirmado sem mudar</p>${lista(resumo.confirmou.map((l) => ({
      titulo: l.descricao || 'Item',
      sub: `confirmado: ${medida(l.quantidade, l.unidade)}`,
      selos: selo('confirmado', `vira confirmado por ${revisao.autorNome || 'profissional'}`),
    })))}</div>`);
  }
  const ignoradas = (revisao.mudancas || []).filter((m) => m.tipo !== 'inclui' && (!mapaDeItens.has(m.item) || !itemAtivo(mapaDeItens.get(m.item)))).length;

  const impacto = vePrecos ? html`<div data-cartao-impacto>${cartao({
    destaque: true,
    titulo: 'Impacto no orçamento',
    selos: exemplo || undefined,
    conteudo: html`${nadaComPreco
    ? html`<p class="forte" data-impacto-sem-preco>${SEM_PRECO}</p>`
    : html`<p class="numero-grande dinheiro" data-impacto="${resumo.impacto}">${impactoAgora}</p>
      ${linhaValor('Hoje', html`<span data-orcamento-antes="${resumo.orcamentoAntes}">${dinheiro(resumo.orcamentoAntes)}</span>`)}
      ${linhaValor('Se aprovar', html`<span data-orcamento-depois="${resumo.orcamentoDepois}">${dinheiro(resumo.orcamentoDepois)}</span>`)}
      ${recalculado ? linhaValor('Na publicação', html`<span data-impacto-na-publicacao="${revisao.impacto}">${impactoNaPublicacao}</span>`) : ''}`}
      ${semPreco ? textoMudo(`${semPreco} ${semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência: ${semPreco === 1 ? 'ficou' : 'ficaram'} fora da conta. O app não inventa valor.`) : ''}`,
  })}</div>` : '';

  const avisos = resumo.avisos.length ? secao('Antes de aprovar', html`<div class="pilha-p" data-avisos="${resumo.avisos.length}">
    ${resumo.avisos.map((a) => html`<div data-aviso="${a.aviso}">${nota({ tipo: 'alerta', titulo: `${a.descricao || 'Item'}:`, texto: a.texto })}</div>`)}
    ${textoMudo('Os avisos não impedem aprovar.')}
  </div>`) : '';

  ctx.mostrar(html`<div class="pilha revisoes" data-tela-da-revisao="decidir">
    ${topo(revisao, `${revisao.autorNome || 'Sem nome'} · publicada em ${data(revisao.publicadaEm)}`)}
    ${recalculado ? html`<div data-recalculado>${nota({
    tipo: 'alerta',
    titulo: 'A lista mudou depois da publicação.',
    texto: vePrecos
      ? `Outra revisão, um ajuste ou um preço novo entrou no meio. O impacto foi recalculado com a lista de agora: ${impactoAgora} (na publicação: ${impactoNaPublicacao}).`
      : 'Outra revisão ou um ajuste entrou no meio. O que a revisão muda foi conferido de novo com a lista de agora.',
  })}</div>` : ''}
    ${nota({ tipo: 'info', texto: 'Nada mudou no orçamento ainda. Ele muda na hora em que você aprovar.' })}
    ${cartaoDoArquivo({ obraId: obra.id, revisao, info, podeTrocar: false })}
    ${viraProjetoDaObra(revisao) ? html`<div data-vira-projeto>${nota({ tipo: 'info', texto: 'Aprovada, esta revisão vira o projeto da obra. O desenho da tela da planta passa a ser o estudo do app (antes do projeto).' })}</div>` : ''}
    ${secao('O que muda', html`<div class="pilha-p" data-o-que-muda>${blocos.length ? blocos : html`<p class="mudo">Nenhuma mudança vale com a lista de agora.</p>`}
      ${ignoradas ? textoMudo(`${ignoradas} ${ignoradas === 1 ? 'item citado já saiu' : 'itens citados já saíram'} da lista e não ${ignoradas === 1 ? 'muda' : 'mudam'}.`) : ''}</div>`, exemplo || undefined)}
    ${impacto}
    ${avisos}
    <div class="folha-acoes revisoes-decisao">
      ${botao({ rotulo: 'Aprovar', acao: 'aprovar', icone: 'certo', largo: true })}
      ${botao({ rotulo: 'Recusar', acao: 'recusar', tipo: 'secundario', largo: true })}
    </div>
    ${textoMudo(`Ao aprovar, os itens citados viram "confirmado por ${revisao.autorNome || 'profissional'}" e o orçamento muda na hora. Recusar pede o motivo e não muda nada.`)}
    ${cartaoDoEstudo({ obra, estado: estudo })}
    ${voltarAsRevisoes(obra.id)}
  </div>`);

  ligarEstudo(ctx, obra, estudo);
  ctx.acoes({
    'abrir-arquivo': () => abrirOuBaixar(revisao),
    aprovar: async () => {
      if (recalculado) {
        const sim = await confirmar({
          titulo: 'A lista mudou desde a publicação',
          texto: vePrecos
            ? `O impacto agora é ${impactoAgora} (na publicação era ${impactoNaPublicacao}). Aprovar com o impacto de agora?`
            : 'O que a revisão muda foi conferido com a lista de agora. Aprovar assim?',
          sim: 'Aprovar assim',
        });
        if (!sim) return;
      }
      const r = await aprovar({ obra, revisaoId: revisao.id, marca });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        if (r.recalcular) ctx.atualizar();
        return;
      }
      aviso(vePrecos && !nadaComPreco ? `Revisão aprovada. Impacto: ${comSinal(r.impacto)}.` : 'Revisão aprovada.', { tipo: 'ok' });
      ctx.atualizar();
    },
    recusar: async () => {
      const motivo = await perguntar({
        titulo: `Recusar a ${tituloDaRevisao(revisao)}`,
        texto: 'Diga o motivo. Nada muda na lista nem no orçamento: a revisão fica no histórico e o profissional monta a próxima.',
        rotulo: 'Motivo da recusa',
        linhas: 3,
        sim: 'Recusar',
        obrigatorio: true,
      });
      if (motivo === null) return;
      const r = await recusar({ obra, revisaoId: revisao.id, motivo });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      aviso('Revisão recusada. Nada mudou na lista.', { tipo: 'ok' });
      ctx.atualizar();
    },
  });
}

// ───────────────────────── só leitura ─────────────────────────

async function telaDeLeitura(ctx, { obra, revisao, lido, vePrecos }) {
  const info = await infoDoProjeto(revisao.arquivo);
  const quem = ctx.atuante;
  const meu = ehAutor(revisao, quem);
  const minhas = ctx.pode('publicarRevisao') ? disciplinasDoAtuante(quem, lido.itens, lido.revisoes, lido.membros || []) : [];
  const linhas = (revisao.mudancas || []).map((m) => linhaDaMudanca(m, lido.mapaDeItens));
  let situacao;
  if (revisao.situacao === 'recusada') {
    situacao = html`<div data-motivo>${nota({ tipo: 'alerta', titulo: `Recusada em ${data(revisao.decididaEm)}. Motivo:`, texto: revisao.motivo || 'sem motivo' })}</div>`;
  } else if (revisao.situacao === 'aprovada') {
    situacao = nota({ tipo: 'ok', texto: `Aprovada em ${data(revisao.decididaEm)}. Os itens citados viraram "confirmado por ${revisao.autorNome || 'profissional'}".` });
  } else if (revisao.situacao === 'publicada') {
    situacao = nota({ tipo: 'info', texto: `Publicada em ${data(revisao.publicadaEm)}. Esperando a decisão do titular: nada mudou no orçamento ainda.` });
  } else {
    situacao = nota({ tipo: 'info', texto: meu
      ? 'Esta disciplina não é sua nesta obra: o rascunho fica só para leitura.'
      : `Rascunho de ${revisao.autorNome || 'Sem nome'}: ainda não foi publicado. Nada muda no orçamento.` });
  }
  const comValor = vePrecos && (revisao.situacao === 'aprovada' || revisao.situacao === 'publicada');
  const proxima = revisao.situacao === 'recusada' && meu && minhas.includes(revisao.disciplina);
  const projeto = projetoDaObra(lido.revisoes);
  const ehOProjeto = Boolean(projeto) && projeto.revisao === revisao.id;
  const estudo = revisao.tipo === 'projeto' ? await estadoDoEstudo(ctx, obra, lido.revisoes) : null;
  ctx.mostrar(html`<div class="pilha revisoes" data-tela-da-revisao="leitura">
    ${topo(revisao, `${rotulo('tipoDeRevisao', revisao.tipo)} · ${revisao.autorNome || 'Sem nome'}`)}
    ${situacao}
    ${ehOProjeto ? html`<div data-e-o-projeto-da-obra>${nota({ tipo: 'ok', titulo: 'É o projeto da obra.', texto: textoDoProjetoDaObra(projeto) })}</div>` : ''}
    ${cartaoDoArquivo({ obraId: obra.id, revisao, info, podeTrocar: false })}
    ${cartao({
    titulo: `Mudanças (${linhas.length})`,
    selos: comValor ? seloDePreco(obra) || undefined : undefined,
    conteudo: html`${linhas.length ? lista(linhas) : html`<p class="mudo">Nenhuma mudança.</p>`}
      ${comValor ? linhaValor(revisao.situacao === 'aprovada' ? 'Impacto aprovado' : 'Impacto na publicação', html`<span data-impacto="${revisao.impacto}">${textoDoImpacto(revisao, lido.mapaDeItens, lido.contexto)}</span>`) : ''}`,
  })}
    ${proxima ? html`<div class="acoes">${botao({ rotulo: 'Montar a próxima', acao: 'proxima', icone: 'lapis', largo: true })}</div>` : ''}
    ${cartaoDoEstudo({ obra, estado: estudo })}
    ${voltarAsRevisoes(obra.id)}
  </div>`);
  ligarEstudo(ctx, obra, estudo);
  ctx.acoes({
    'abrir-arquivo': () => abrirOuBaixar(revisao),
    proxima: async () => {
      const r = await montarRascunho({ obra, disciplina: revisao.disciplina });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      ctx.ir(rotaDaRevisao(obra.id, r.revisao.id));
    },
  });
}

export async function renderRevisao(ctx, obraId, revisaoId) {
  if (ctx.papel === 'contador') {
    ctx.mostrar(semRevisoesParaOPapel(obraId));
    return;
  }
  ctx.observar(['itens', 'revisoes', 'compras', 'pedidos', 'obras', 'membros']);
  const { obra } = ctx;
  const revisao = await dados.ler('revisoes', revisaoId);
  if (!revisao || !vale(revisao) || revisao.obra !== obraId) {
    ctx.mostrar(revisaoNaoEncontrada(obraId));
    return;
  }
  const lido = await lerDaObra(obra, { compras: true, pedidos: true, membros: true, etapas: true });
  const base = { obra, revisao, lido, vePrecos: ctx.pode('verPrecos') };
  if (revisao.tipo === 'estimativa') return telaDaR00(ctx, base);
  if (revisao.tipo === 'ajuste') return telaDoAjuste(ctx, base);
  if (revisao.situacao === 'rascunho') {
    return podeEditar(ctx, revisao, lido) ? telaDoRascunho(ctx, base) : telaDeLeitura(ctx, base);
  }
  if (revisao.situacao === 'publicada' && ctx.pode('aprovarRevisao')) return telaDaDecisao(ctx, base);
  return telaDeLeitura(ctx, base);
}

