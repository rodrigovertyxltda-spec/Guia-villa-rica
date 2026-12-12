// Peças comuns das telas de revisões de projeto: leitura dos dados da obra, endereços, rótulos, autoria,
// disciplinas de quem está agindo, a marca da lista (para o recálculo na aprovação) e o cartão
// "Estimado × confirmado", que o Resumo da obra também pode usar.
// Só tela: as contas ficam em js/nucleo/revisoes.js e js/nucleo/orcamento.js.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import { orcamentoDaObra, obraUsaExemplo, precoDoItem } from '../../nucleo/orcamento.js';
import { nomeDaRevisao, disciplinasDaObra, disciplinasDoMembro, camposQueMudam, produtoTrocado } from '../../nucleo/revisoes.js';
import { formatarQuantidade } from '../../nucleo/dinheiro.js';
import { vale, itemAtivo, rotulo, PAPEIS_DE_PROJETO } from '../../nucleo/modelo.js';
import { html, cru, selo, etiqueta, dinheiro, cartao, progresso, botao, vazio, nota, icone, saibaMais } from '../../ui.js';

/** Maior arquivo de projeto aceito: 20 MB (seção 6.1). */
export const LIMITE_DO_ARQUIVO = 20 * 1024 * 1024;

/** Linhas de item desenhadas de cada vez (lista do pacote pode ter centenas). */
export const LINHAS_POR_VEZ = 40;

const ID_DE_ROTA = /^[a-z0-9]+$/;

/** Endereço (sem "#") de uma tela da obra. */
export function rotaDaObra(obraId, sufixo = '') {
  return sufixo ? `obra-${obraId}-${sufixo}` : `obra-${obraId}`;
}

/** Endereço da tela de uma revisão (e das telas dela: 'itens', 'arquivo'), ou null se o id não cabe num endereço. */
export function rotaDaRevisao(obraId, revisaoId, sufixo = '') {
  if (!ID_DE_ROTA.test(String(revisaoId || ''))) return null;
  return `obra-${obraId}-revisao-${revisaoId}${sufixo ? `-${sufixo}` : ''}`;
}

/** Endereço do detalhe de um item da lista, ou null. */
export function rotaDoItem(obraId, itemId) {
  return ID_DE_ROTA.test(String(itemId || '')) ? `obra-${obraId}-item-${itemId}` : null;
}

/** Nome de tela da disciplina: 'eletrica' → 'elétrica'; texto livre do pacote fica como veio. */
export function nomeDaDisciplina(disciplina) {
  return rotulo('disciplina', disciplina) || 'outras';
}

/** "R01 · estrutura", "ajuste · elétrica". */
export function tituloDaRevisao(revisao) {
  return `${nomeDaRevisao(revisao)} · ${nomeDaDisciplina(revisao.disciplina)}`;
}

/** Disciplina de um item (sem disciplina conta como "outras", como na R00). */
export function disciplinaDoItem(item) {
  const d = typeof item?.disciplina === 'string' ? item.disciplina.trim() : '';
  return d || 'outras';
}

/** Etiqueta da situação: rascunho, publicada, aprovada, recusada. */
export function seloDaSituacao(revisao) {
  const tons = { rascunho: 'neutro', publicada: 'alerta', aprovada: 'ok', recusada: 'perigo' };
  const texto = rotulo('situacaoDaRevisao', revisao?.situacao) || 'rascunho';
  return html`<span data-situacao="${revisao?.situacao || ''}">${etiqueta(texto, tons[revisao?.situacao] || 'neutro')}</span>`;
}

/** Selo "simulado neste aparelho" do que foi feito em "ver como". */
export function seloDoSimulado(doc) {
  return doc && doc.simulado ? selo('simulado') : '';
}

/** "+ R$ 200,00", "− R$ 50,00", "R$ 0,00". */
export function comSinal(centavos) {
  const v = Math.round(Number(centavos) || 0);
  if (!v) return dinheiro(0);
  return v > 0 ? `+ ${dinheiro(v)}` : `− ${dinheiro(Math.abs(v))}`;
}

/** "120 un". */
export function medida(quantidade, unidade) {
  const q = formatarQuantidade(Number(quantidade) || 0);
  return unidade ? `${q} ${unidade}` : q;
}

/** Quem grava como autor: a conta da pessoa, ou o cadastro dela na obra (como no ajuste à mão). */
export function autorDe(quem) {
  return quem?.membro?.conta || quem?.membro?.id || null;
}

/** A revisão é de quem está agindo agora? */
export function ehAutor(revisao, quem) {
  const autor = revisao?.autor;
  if (!autor || !quem?.membro) return false;
  return autor === quem.membro.id || (Boolean(quem.membro.conta) && autor === quem.membro.conta);
}

/**
 * Disciplinas em que quem está agindo monta revisão: só para engenheiro, arquiteto, paisagista e agrônomo, e só as
 * escolhidas no convite (lista vazia: todas as da obra, pela regra de js/nucleo/revisoes.js).
 */
export function disciplinasDoAtuante(quem, itens, revisoes, membros) {
  if (!quem || !PAPEIS_DE_PROJETO.includes(quem.papel)) return [];
  return disciplinasDoMembro(quem.membro, disciplinasDaObra(itens, revisoes, membros));
}

/**
 * Lê de uma vez o que as telas de revisões usam.
 * @param {object} obra
 * @param {{compras?: boolean, pedidos?: boolean, membros?: boolean, etapas?: boolean}} [o]
 */
export async function lerDaObra(obra, o = {}) {
  const id = obra.id;
  const pedir = {
    itens: dados.listar('itens', { obra: id }),
    revisoes: dados.listar('revisoes', { obra: id }),
    contexto: bases.contextoDaObra(obra),
  };
  if (o.compras) pedir.compras = dados.listar('compras', { obra: id });
  if (o.pedidos) pedir.pedidos = dados.listar('pedidos', { obra: id });
  if (o.membros) pedir.membros = dados.listar('membros', { obra: id });
  if (o.etapas) {
    pedir.etapas = dados.listar('etapas', { obra: id, ordem: 'ordem' });
    pedir.locais = dados.listar('locais', { obra: id, ordem: 'ordem' });
  }
  const nomes = Object.keys(pedir);
  const valores = await Promise.all(nomes.map((n) => pedir[n]));
  const lido = Object.fromEntries(nomes.map((n, i) => [n, valores[i]]));
  lido.itens = lido.itens.filter(vale);
  lido.revisoes = lido.revisoes.filter(vale);
  if (lido.compras) lido.compras = lido.compras.filter(vale);
  if (lido.pedidos) lido.pedidos = lido.pedidos.filter(vale);
  if (lido.membros) lido.membros = lido.membros.filter((m) => vale(m) && m.situacao !== 'removido');
  lido.mapaDeItens = new Map(lido.itens.map((i) => [i.id, i]));
  return lido;
}

/** Revisões em ordem de histórico: R00 primeiro, depois pela data; rascunhos no fim. */
export function emOrdemDeHistorico(revisoes) {
  const quando = (r) => String(r.decididaEm || r.publicadaEm || r.criadoEm || '');
  const peso = (r) => (r.tipo === 'estimativa' ? 0 : (r.situacao === 'rascunho' ? 2 : 1));
  return [...revisoes].sort((a, b) => (peso(a) - peso(b))
    || quando(a).localeCompare(quando(b))
    || ((Number(a.numero) || 0) - (Number(b.numero) || 0)));
}

// ───────────────────────── marca da lista (recálculo antes de aprovar) ─────────────────────────

/** Resumo curto (FNV-1a) de um texto comprido. */
function resumir(texto) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${texto.length.toString(36)}-${h.toString(36)}`;
}

/** Ids das revisões aprovadas (R00, ajustes e de profissional), em ordem: muda quando outra é aprovada no meio. */
export function marcaDasAprovadas(revisoes) {
  return (revisoes || [])
    .filter((r) => vale(r) && r.situacao === 'aprovada')
    .map((r) => r.id)
    .sort()
    .join('|');
}

/**
 * Marca do que o impacto usa: os itens (quantidade, produto, origem, se estão na lista, preço informado),
 * o mês da tabela e as revisões aprovadas. Se a marca mudou entre a tela e o toque em "Aprovar", o impacto
 * mostrado já não vale e a tela recalcula antes de gravar.
 */
export function marcaDaLista(itens, revisoes, contexto) {
  const partes = (itens || [])
    .filter(vale)
    .map((i) => [i.id, i.quantidade, i.codigo, i.descricao, i.unidade, i.origem, itemAtivo(i) ? 1 : 0, i.precoInformado ?? ''].join('~'))
    .sort();
  return resumir(`${contexto?.mes ?? ''}#${marcaDasAprovadas(revisoes)}#${partes.join('|')}`);
}

/**
 * A lista mudou desde a publicação nos itens que a revisão cita? (outra revisão aprovada, ajuste à mão,
 * item que saiu). Olha o retrato "de" gravado em cada mudança contra o item de agora.
 */
export function citadosMudaram(revisao, mapaDeItens) {
  for (const m of revisao.mudancas || []) {
    if (m.tipo === 'inclui' || !m.item) continue;
    const atual = mapaDeItens.get(m.item);
    if (!atual || !itemAtivo(atual)) return true;
    const de = m.de || {};
    if (Number(de.quantidade) !== Number(atual.quantidade)) return true;
    if ((de.codigo ?? '') !== (atual.codigo ?? '') || (de.descricao ?? '') !== (atual.descricao ?? '') || (de.unidade ?? '') !== (atual.unidade ?? '')) return true;
  }
  return false;
}

/**
 * Nenhuma mudança de valor da revisão tem preço de referência (obra do pacote sem tabela, item novo fora da tabela):
 * o impacto não é "R$ 0,00", é "sem preço de referência". O app nunca inventa valor.
 * "Confirma" não muda valor e não conta. Revisão só com "confirma" devolve false (o impacto é zero de verdade).
 */
export function revisaoSemPreco(revisao, mapaDeItens, contexto) {
  const mudamValor = (revisao?.mudancas || []).filter((m) => m.tipo !== 'confirma');
  if (!mudamValor.length) return false;
  const semPreco = (x) => precoDoItem(x, contexto).preco === null;
  return mudamValor.every((m) => {
    if (m.tipo === 'inclui') return semPreco({ ...(m.para || {}), precoInformado: null });
    const atual = mapaDeItens.get(m.item) || { ...(m.de || {}), precoInformado: null };
    if (m.tipo === 'retira') return semPreco(atual);
    // Produto trocado não leva o preço informado do anterior (como na aprovação).
    const depois = { ...atual, ...camposQueMudam(m), ...(produtoTrocado(m) ? { precoInformado: null } : {}) };
    return semPreco(atual) && semPreco(depois);
  });
}

/** Impacto para a tela: "+ R$ 200,00", ou "sem preço de referência" quando nada do que muda tem preço. */
export function textoDoImpacto(revisao, mapaDeItens, contexto, centavos = revisao?.impacto) {
  return revisaoSemPreco(revisao, mapaDeItens, contexto) ? SEM_PRECO : comSinal(centavos);
}

export const SEM_PRECO = 'sem preço de referência';

// ───────────────────────── estimado × confirmado ─────────────────────────

/**
 * Estimado × confirmado da obra (regra pura em cima de orcamentoDaObra):
 * percentual confirmado = valor dos itens confirmados ÷ orçamento, em pontos inteiros. Sem nenhum preço, conta
 * pelos itens (a mesma regra do orçamento).
 * @returns {{percentual: number, confirmado: number, estimado: number, total: number, semPreco: number,
 *   itensConfirmados: number, itensAtivos: number, percentualDeItens: number, exemplo: boolean, peloValor: boolean}}
 */
export function estimadoConfirmado(itens, contexto, orcamento = null) {
  // O orçamento da tela, quando vem pronto (o Resumo e a aba Orçamento usam o total com a referência do estado:
  // orcamentoComReferencia(...).orcamento); sem ele, o preço de loja (orcamentoDaObra).
  const o = orcamento && Number.isSafeInteger(orcamento.total) ? orcamento : orcamentoDaObra(itens, contexto);
  const ativos = (itens || []).filter(itemAtivo);
  const itensConfirmados = ativos.filter((i) => i.origem === 'confirmado').length;
  return {
    percentual: o.percentualConfirmado,
    confirmado: o.confirmado,
    estimado: o.estimado,
    total: o.total,
    semPreco: o.semPreco,
    itensConfirmados,
    itensAtivos: ativos.length,
    percentualDeItens: ativos.length ? Math.round((itensConfirmados / ativos.length) * 100) : 0,
    exemplo: o.exemplo,
    peloValor: o.total > 0,
  };
}

/**
 * Cartão "Estimado × confirmado" (tela de revisões e Resumo da obra).
 * Quem vê preço vê o percentual pelo valor e os dois valores; quem não vê preço vê só a contagem de itens
 * (nenhum valor em reais entra no HTML).
 * orcamento: o orçamento que a tela mostra no total (reconferência da etapa B: o Resumo mostrava o total com a
 * referência do estado e, neste cartão, o "Estimado" pelo preço de loja; dois números para o mesmo estimado). selos: o
 * selo da origem do preço (sem ele, "preço de exemplo" quando a obra usa a tabela de exemplo).
 * origem: a frase de onde vêm os valores, quando não é só o preço de loja ("referência do estado + preço de loja de
 * exemplo").
 * @param {{obra: object, itens: object[], contexto: object, vePrecos: boolean, publicadas?: number, comLink?: boolean,
 *   orcamento?: object|null, selos?: unknown, origem?: string}} o
 */
export function cartaoEstimadoConfirmado(o) {
  const ec = estimadoConfirmado(o.itens, o.contexto, o.orcamento);
  const doPreco = o.selos !== undefined ? o.selos : (obraUsaExemplo(o.obra) ? selo('exemplo') : '');
  const exemplo = o.vePrecos ? doPreco : '';
  const contagem = `${ec.itensConfirmados} de ${ec.itensAtivos} ${ec.itensAtivos === 1 ? 'item confirmado' : 'itens confirmados'}`;
  const porQuem = o.obra && o.obra.pacote === true ? 'projeto' : 'profissional';
  let corpo;
  if (o.vePrecos) {
    corpo = html`
      ${progresso({ valor: ec.percentual, rotulo: `Confirmado por ${porQuem}`, detalhe: `${ec.percentual}% confirmado` })}
      ${ec.peloValor ? html`<div class="par-de-valores revisoes-par">
        <div data-parte-confirmada>${icone('certo', 'par-icone')}<p class="mudo">Confirmado</p><p class="forte dinheiro">${dinheiro(ec.confirmado)}</p>${selo('confirmado')}</div>
        <div data-parte-estimada>${icone('calculadora', 'par-icone')}<p class="mudo">Estimado</p><p class="forte dinheiro">${dinheiro(ec.estimado)}</p>${selo('estimado')}</div>
      </div>
      ${o.origem ? html`<p class="mudo pequeno" data-origem-do-estimado>Valores pela ${o.origem}, como o orçamento da obra.</p>` : ''}
      ${saibaMais(html`<p>Percentual confirmado = valor dos itens confirmados ÷ total da lista (${contagem}).</p>`, 'Como é a conta')}`
    : html`<p class="mudo pequeno">Nenhum item tem preço ainda: o percentual conta os itens (${contagem}).</p>`}
      ${ec.semPreco > 0 && ec.peloValor ? html`<p class="mudo pequeno">${ec.semPreco} ${ec.semPreco === 1 ? 'item sem preço de referência ficou' : 'itens sem preço de referência ficaram'} fora da conta.</p>` : ''}`;
  } else {
    corpo = html`
      ${progresso({ valor: ec.percentualDeItens, rotulo: `Itens confirmados por ${porQuem}`, detalhe: `${ec.percentualDeItens}%` })}
      <p class="mudo pequeno">${contagem}. Os valores aparecem só para quem vê preços.</p>`;
  }
  const publicadas = Number(o.publicadas) || 0;
  return html`<div data-estimado-confirmado data-percentual-confirmado="${o.vePrecos ? ec.percentual : ec.percentualDeItens}" data-pelo="${o.vePrecos ? 'valor' : 'itens'}">${cartao({
    titulo: 'Estimado × confirmado',
    icone: 'carimbo',
    selos: exemplo || undefined,
    conteudo: html`${corpo}
      ${publicadas > 0 ? nota({ tipo: 'alerta', texto: `${publicadas} ${publicadas === 1 ? 'revisão publicada espera' : 'revisões publicadas esperam'} decisão do titular.` }) : ''}`,
    rodape: o.comLink ? botao({ rotulo: 'Ver revisões de projeto', href: `#${rotaDaObra(o.obra.id, 'revisoes')}`, tipo: 'texto', icone: 'carimbo' }) : undefined,
  })}</div>`;
}

// ───────────────────────── telas de recado ─────────────────────────

/** Revisão que não existe (endereço velho, apagada, de outra obra). */
export function revisaoNaoEncontrada(obraId) {
  return vazio({
    icone: 'carimbo',
    titulo: 'Revisão não encontrada',
    texto: 'Ela pode ter sido descartada ou ser de outra obra.',
    acoes: botao({ rotulo: 'Ver revisões de projeto', href: `#${rotaDaObra(obraId, 'revisoes')}`, tipo: 'secundario', icone: 'carimbo' }),
  });
}

/** Tela do contador: revisões de projeto não fazem parte do trabalho dele. */
export function semRevisoesParaOPapel(obraId) {
  return vazio({
    icone: 'carimbo',
    titulo: 'Revisões de projeto',
    texto: 'Esta parte é do titular e dos profissionais de projeto da obra.',
    acoes: botao({ rotulo: 'Voltar ao resumo da obra', href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'voltar' }),
  });
}

/** Linha de texto pequena e muda. */
export function textoMudo(texto) {
  return html`<p class="mudo pequeno">${texto}</p>`;
}

/** Trecho vazio, para selos e lados opcionais. */
export const NADA = cru('');
