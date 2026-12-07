// Revisões de projeto: numeração por disciplina, mudanças (altera, inclui, retira, confirma),
// impacto no orçamento, aprovação, recusa e ajuste à mão.
// Enquanto a revisão não é aprovada, nada muda nos itens nem no orçamento.

import { vale, porId, itemAtivo, DISCIPLINAS } from './modelo.js';
import { formatarQuantidade } from './dinheiro.js';
import { SITUACOES_EM_ABERTO } from './pedidos.js';
import { orcamentoDaObra, valorDoItem } from './orcamento.js';

/** @typedef {import('./modelo.js').Item} Item */
/** @typedef {import('./modelo.js').Revisao} Revisao */
/** @typedef {import('./modelo.js').Mudanca} Mudanca */
/** @typedef {import('./modelo.js').Compra} Compra */
/** @typedef {import('./modelo.js').Pedido} Pedido */
/** @typedef {import('./orcamento.js').ContextoDePreco} ContextoDePreco */

/** Nome de tela do ajuste à mão, que não ocupa número de revisão. */
export const ROTULO_DO_AJUSTE = 'ajuste';

/**
 * 'R00', 'R01', 'R12'.
 * @param {number} numero
 * @returns {string}
 */
export function rotuloDaRevisao(numero) {
  return `R${String(Math.max(0, Math.trunc(Number(numero) || 0))).padStart(2, '0')}`;
}

/**
 * Nome de tela de uma revisão: 'R00', 'R01'… ou 'ajuste' para o ajuste à mão.
 * @param {Revisao} revisao
 * @returns {string}
 */
export function nomeDaRevisao(revisao) {
  if (revisao?.tipo === 'ajuste' || revisao?.numero === null || revisao?.numero === undefined) return ROTULO_DO_AJUSTE;
  return rotuloDaRevisao(revisao.numero);
}

/**
 * Próximo número de revisão de uma disciplina: o maior que já existe mais um.
 * Contam as revisões de estimativa e de projeto (rascunho e recusada também). O ajuste à mão
 * não ocupa número: R01, R02… são só das revisões de profissional. Sem nenhuma, começa em 0.
 * @param {Revisao[]} revisoes
 * @param {string} disciplina
 * @returns {number}
 */
export function proximoNumero(revisoes, disciplina) {
  let maior = -1;
  for (const revisao of revisoes || []) {
    if (!vale(revisao) || revisao.disciplina !== disciplina || revisao.tipo === 'ajuste') continue;
    if (revisao.numero === null || revisao.numero === undefined || revisao.numero === '') continue;
    if (Number.isFinite(Number(revisao.numero))) maior = Math.max(maior, Number(revisao.numero));
  }
  return maior + 1;
}

/**
 * Disciplinas de uma obra: as fixas do app mais as que aparecem nos itens e nas revisões dela.
 * No pacote de conteúdo a disciplina é texto livre (a frente: "Civil", "Estrutura metálica"…): ela entra na
 * lista como foi escrita, e a numeração das revisões vale para ela do mesmo jeito (R00, R01… por disciplina).
 * @param {Item[]|null|undefined} itens itens da obra
 * @param {Revisao[]|null|undefined} revisoes revisões da obra
 * @param {Array<{disciplinas?: string[], removido?: boolean}>|null} [membros] se vier, entram também as
 *   disciplinas que o titular escolheu para cada profissional no convite (membros.disciplinas)
 * @returns {string[]} primeiro as fixas, na ordem do app; depois as outras, em ordem alfabética
 */
export function disciplinasDaObra(itens, revisoes, membros = null) {
  const outras = new Set();
  const juntar = (texto) => {
    const nome = typeof texto === 'string' ? texto.trim() : '';
    if (nome && !DISCIPLINAS.includes(nome)) outras.add(nome);
  };
  for (const item of itens || []) if (vale(item)) juntar(item.disciplina);
  for (const revisao of revisoes || []) if (vale(revisao)) juntar(revisao.disciplina);
  for (const membro of membros || []) if (vale(membro)) for (const d of Array.isArray(membro.disciplinas) ? membro.disciplinas : []) juntar(d);
  return [...DISCIPLINAS, ...[...outras].sort((a, b) => a.localeCompare(b, 'pt-BR'))];
}

/**
 * Disciplinas em que uma pessoa da obra publica revisão: as que o titular escolheu para ela no convite
 * (membros.disciplinas). Lista vazia ou ausente quer dizer "sem restrição": vale qualquer disciplina da obra.
 * @param {{disciplinas?: string[]}|null|undefined} membro
 * @param {string[]} daObra o que disciplinasDaObra devolveu
 * @returns {string[]}
 */
export function disciplinasDoMembro(membro, daObra) {
  const escolhidas = Array.isArray(membro?.disciplinas) ? membro.disciplinas.map((d) => String(d ?? '').trim()).filter(Boolean) : [];
  if (!escolhidas.length) return [...(daObra || [])];
  return [...new Set(escolhidas)];
}

function retrato(item) {
  return { quantidade: item.quantidade, codigo: item.codigo, descricao: item.descricao, unidade: item.unidade };
}

/**
 * Mudança "altera": troca quantidade ou produto de um item da lista.
 * @param {Item} item
 * @param {{quantidade?: number, codigo?: string, descricao?: string, unidade?: string}} para só o que muda
 * @returns {Mudanca}
 */
export function mudancaAltera(item, para) {
  return { tipo: 'altera', item: item.id, de: retrato(item), para: { ...retrato(item), categoria: item.categoria, ...para }, etapa: item.etapa ?? null };
}

/**
 * Mudança "inclui": item novo na lista.
 * @param {{etapa: string|null, local?: string|null, codigo: string, descricao: string, unidade: string, quantidade: number, categoria?: string}} novo
 * @returns {Mudanca}
 */
export function mudancaInclui(novo) {
  return {
    tipo: 'inclui',
    item: null,
    de: null,
    para: {
      quantidade: novo.quantidade, codigo: novo.codigo, descricao: novo.descricao, unidade: novo.unidade,
      categoria: novo.categoria ?? 'material',
    },
    etapa: novo.etapa ?? null,
    local: novo.local ?? null,
  };
}

/**
 * Mudança "retira": o item sai da lista.
 * @param {Item} item
 * @returns {Mudanca}
 */
export function mudancaRetira(item) {
  return { tipo: 'retira', item: item.id, de: retrato(item), para: null, etapa: item.etapa ?? null };
}

/**
 * Mudança "confirma": a quantidade estimada está certa.
 * @param {Item} item
 * @returns {Mudanca}
 */
export function mudancaConfirma(item) {
  return { tipo: 'confirma', item: item.id, de: retrato(item), para: null, etapa: item.etapa ?? null };
}

/**
 * Revisão R00 de cada disciplina: a estimativa do app, aprovada automaticamente,
 * com todos os itens da disciplina listados como incluídos (e ainda estimados).
 * @param {{obra: string, itens: Item[], novoId: () => string, agora: string, autor?: string|null, autorNome?: string}} dados
 * @param {ContextoDePreco} [contexto] se vier, o impacto de cada R00 é o orçamento da disciplina
 * @returns {Revisao[]}
 */
export function revisoesIniciais(dados, contexto) {
  const disciplinas = [...new Set((dados.itens || []).filter(itemAtivo).map((i) => i.disciplina || 'outras'))].sort();
  return disciplinas.map((disciplina) => {
    const itens = dados.itens.filter((i) => itemAtivo(i) && (i.disciplina || 'outras') === disciplina);
    return {
      id: dados.novoId(),
      obra: dados.obra,
      disciplina,
      numero: 0,
      autor: dados.autor ?? null,
      autorNome: dados.autorNome ?? 'Estimativa do app',
      tipo: 'estimativa',
      arquivo: null,
      mudancas: itens.map((item) => ({
        tipo: 'inclui', item: item.id, de: null, para: { ...retrato(item), categoria: item.categoria }, etapa: item.etapa ?? null,
      })),
      impacto: contexto ? orcamentoDaObra(itens, contexto).total : 0,
      situacao: 'aprovada',
      motivo: '',
      publicadaEm: dados.agora,
      decididaEm: dados.agora,
      criadoEm: dados.agora,
    };
  });
}

/**
 * Rascunho de revisão de projeto, já com o número seguinte da disciplina.
 * @param {{obra: string, disciplina: string, autor: string, autorNome: string, arquivo?: string|null,
 *   revisoes: Revisao[], novoId: () => string, agora: string}} dados
 * @returns {Revisao}
 */
export function novaRevisao(dados) {
  return {
    id: dados.novoId(),
    obra: dados.obra,
    disciplina: dados.disciplina,
    numero: proximoNumero(dados.revisoes, dados.disciplina),
    autor: dados.autor,
    autorNome: dados.autorNome,
    tipo: 'projeto',
    arquivo: dados.arquivo ?? null,
    mudancas: [],
    impacto: 0,
    situacao: 'rascunho',
    motivo: '',
    publicadaEm: null,
    decididaEm: null,
    criadoEm: dados.agora,
  };
}

/**
 * Acrescenta uma mudança a um rascunho. Mudança nova para o mesmo item troca a anterior.
 * @param {Revisao} revisao
 * @param {Mudanca} mudanca
 * @returns {Revisao}
 */
export function comMudanca(revisao, mudanca) {
  if (revisao.situacao !== 'rascunho') throw new Error('só rascunho aceita mudança');
  const outras = (revisao.mudancas || []).filter((m) => !(mudanca.item && m.item === mudanca.item));
  return { ...revisao, mudancas: [...outras, mudanca] };
}

const CAMPOS_DA_ALTERACAO = Object.freeze(['quantidade', 'codigo', 'descricao', 'unidade']);

/**
 * Campos que uma mudança "altera" de fato muda: só os que estão diferentes entre `de` (o item quando a revisão
 * foi montada) e `para`. Assim, aprovar uma revisão mais velha depois de uma mais nova não desfaz o que a nova
 * mudou num campo que a velha não pediu para mudar. Mudança sem `de` (registro antigo) aplica o que vier em `para`.
 * @param {Mudanca} mudanca
 * @returns {Partial<Record<'quantidade'|'codigo'|'descricao'|'unidade', any>>}
 */
export function camposQueMudam(mudanca) {
  const para = mudanca?.para || {};
  const de = mudanca?.de || null;
  const campos = {};
  for (const campo of CAMPOS_DA_ALTERACAO) {
    if (para[campo] === undefined || para[campo] === null) continue;
    if (de && de[campo] === para[campo]) continue;
    campos[campo] = para[campo];
  }
  return campos;
}

/**
 * Origem que o item tinha na R00 (a lista do pacote, ou a estimativa): guardada no próprio item na primeira vez
 * que uma revisão aprovada (ou um ajuste à mão) mexe nele, para a tela da R00 continuar mostrando a origem de
 * partida ao lado da de hoje. Item que nenhuma revisão tocou ainda tem a origem de partida em `origem`.
 * @param {Item} item muda no lugar
 */
function guardarOrigemDaR00(item) {
  if (item.origemNaR00 && typeof item.origemNaR00 === 'object') return;
  item.origemNaR00 = { origem: item.origem === 'confirmado' ? 'confirmado' : 'estimado', confirmadoPor: item.confirmadoPor ?? null };
}

/**
 * Origem de um item na R00: { origem, confirmadoPor } de quando a lista começou.
 * @param {Item} item
 * @returns {{origem: 'estimado'|'confirmado', confirmadoPor: string|null}}
 */
export function origemNaR00(item) {
  const guardada = item?.origemNaR00;
  if (guardada && typeof guardada === 'object') {
    return { origem: guardada.origem === 'confirmado' ? 'confirmado' : 'estimado', confirmadoPor: guardada.confirmadoPor ?? null };
  }
  return { origem: item?.origem === 'confirmado' ? 'confirmado' : 'estimado', confirmadoPor: item?.confirmadoPor ?? null };
}

/**
 * Ids dos itens que entraram por revisão aprovada (mudança "inclui" de projeto ou ajuste): não são da R00.
 * @param {Revisao[]} revisoes
 * @param {string} [disciplina]
 * @returns {Set<string>}
 */
export function itensIncluidosPorRevisao(revisoes, disciplina) {
  const ids = new Set();
  for (const r of revisoes || []) {
    if (!vale(r) || r.situacao !== 'aprovada' || r.tipo === 'estimativa') continue;
    if (disciplina !== undefined && (r.disciplina || 'outras') !== disciplina) continue;
    for (const m of r.mudancas || []) if (m && m.tipo === 'inclui' && m.item) ids.add(m.item);
  }
  return ids;
}

/** A mudança troca o produto (código ou descrição)? */
export function produtoTrocado(mudanca) {
  const campos = camposQueMudam(mudanca);
  return 'codigo' in campos || 'descricao' in campos;
}

/**
 * Aplica as mudanças de uma revisão a uma lista de itens, sem olhar a situação dela.
 * Devolve lista nova; a de entrada não é alterada.
 * - revisão de projeto: os itens citados viram "confirmado", com o nome do autor;
 * - ajuste à mão: a quantidade muda e o item fica "estimado";
 * - estimativa (R00): não muda nada, os itens já são a própria estimativa.
 * @param {Item[]} itens
 * @param {Revisao} revisao
 * @param {{novoId?: () => string, agora?: string}} [opcoes]
 * @returns {{itens: Item[], mudancas: Mudanca[], ignoradas: number[]}} mudancas volta com o id dos itens incluídos
 */
export function aplicarMudancas(itens, revisao, opcoes = {}) {
  const lista = (itens || []).map((item) => ({ ...item }));
  const mudancas = (revisao.mudancas || []).map((m) => ({ ...m }));
  const ignoradas = [];
  if (revisao.tipo === 'estimativa') return { itens: lista, mudancas, ignoradas };
  const indice = new Map(lista.map((item, i) => [item.id, i]));
  const deProjeto = revisao.tipo === 'projeto';
  const marca = deProjeto
    ? { origem: 'confirmado', confirmadoPor: revisao.autorNome || null }
    : { origem: 'estimado', confirmadoPor: null };
  let provisorio = 0;

  mudancas.forEach((mudanca, posicao) => {
    if (mudanca.tipo === 'inclui') {
      const para = mudanca.para || {};
      const id = mudanca.item || (opcoes.novoId ? opcoes.novoId() : `provisorio${provisorio += 1}`);
      if (indice.has(id)) { ignoradas.push(posicao); return; }
      mudanca.item = id;
      indice.set(id, lista.length);
      lista.push({
        id,
        obra: revisao.obra,
        etapa: mudanca.etapa ?? null,
        local: mudanca.local ?? null,
        disciplina: revisao.disciplina,
        codigo: para.codigo ?? '',
        descricao: para.descricao ?? '',
        unidade: para.unidade ?? '',
        quantidade: Number(para.quantidade) || 0,
        categoria: para.categoria ?? 'material',
        ...marca,
        precoInformado: null,
        ativo: true,
        criadoEm: opcoes.agora,
      });
      return;
    }
    const i = indice.get(mudanca.item);
    // Item que já saiu da lista (outra revisão aprovada o retirou) não muda mais: a mudança fica ignorada.
    if (i === undefined || !itemAtivo(lista[i])) { ignoradas.push(posicao); return; }
    const item = lista[i];
    if (['altera', 'retira', 'confirma'].includes(mudanca.tipo)) guardarOrigemDaR00(item);
    if (mudanca.tipo === 'altera') {
      for (const [campo, valor] of Object.entries(camposQueMudam(mudanca))) item[campo] = valor;
      // Produto trocado não herda o preço informado do produto anterior: fica sem preço de referência
      // até alguém informar o preço do produto novo. Também não herda o fator da escolha da conversa "Detalhar a obra"
      // (a telha térmica escolhida na conversa vale para a telha da estimativa, não para o produto novo).
      if (produtoTrocado(mudanca)) {
        item.precoInformado = null;
        if (item.fatorDaEscolha) item.fatorDaEscolha = null;
      }
      Object.assign(item, marca);
    } else if (mudanca.tipo === 'retira') {
      item.ativo = false;
      Object.assign(item, marca);
    } else if (mudanca.tipo === 'confirma') {
      Object.assign(item, marca);
    } else {
      ignoradas.push(posicao);
      return;
    }
    if (opcoes.agora) item.atualizadoEm = opcoes.agora;
  });
  return { itens: lista, mudancas, ignoradas };
}

/**
 * Itens como ficariam se a revisão fosse aprovada agora (para mostrar antes de decidir).
 * @param {Item[]} itens
 * @param {Revisao} revisao
 * @returns {Item[]}
 */
export function simularRevisao(itens, revisao) {
  return aplicarMudancas(itens, revisao).itens;
}

/**
 * Itens que valem para o orçamento diante de uma revisão: só a aprovada muda alguma coisa.
 * Rascunho, publicada e recusada devolvem os itens como estão.
 * @param {Item[]} itens
 * @param {Revisao} revisao
 * @param {{novoId?: () => string, agora?: string}} [opcoes]
 * @returns {Item[]}
 */
export function itensDepoisDaRevisao(itens, revisao, opcoes) {
  if (revisao.situacao !== 'aprovada') return (itens || []).map((item) => ({ ...item }));
  return aplicarMudancas(itens, revisao, opcoes).itens;
}

/**
 * Impacto de uma revisão em centavos: orçamento depois − orçamento antes.
 * @param {Item[]} itens itens atuais da obra
 * @param {Revisao} revisao
 * @param {ContextoDePreco} contexto
 * @returns {number}
 */
export function impactoDaRevisao(itens, revisao, contexto) {
  return orcamentoDaObra(simularRevisao(itens, revisao), contexto).total - orcamentoDaObra(itens, contexto).total;
}

/**
 * Publica um rascunho: grava o impacto calculado na hora. Não mexe em item nenhum.
 * @param {Revisao} revisao
 * @param {Item[]} itens
 * @param {ContextoDePreco} contexto
 * @param {{agora: string}} opcoes
 * @returns {Revisao}
 */
export function publicarRevisao(revisao, itens, contexto, opcoes) {
  if (revisao.situacao !== 'rascunho') throw new Error('só rascunho pode ser publicado');
  return {
    ...revisao,
    situacao: 'publicada',
    impacto: impactoDaRevisao(itens, revisao, contexto),
    publicadaEm: opcoes.agora,
    atualizadoEm: opcoes.agora,
  };
}

/**
 * Aprova uma revisão publicada: os itens mudam na hora e o impacto gravado é o real.
 * @param {Revisao} revisao
 * @param {Item[]} itens
 * @param {ContextoDePreco} contexto
 * @param {{agora: string, novoId: () => string}} opcoes
 * @returns {{revisao: Revisao, itens: Item[], ignoradas: number[]}}
 */
export function aprovarRevisao(revisao, itens, contexto, opcoes) {
  if (revisao.situacao !== 'publicada') throw new Error('só revisão publicada pode ser aprovada');
  const aplicada = aplicarMudancas(itens, revisao, opcoes);
  const impacto = orcamentoDaObra(aplicada.itens, contexto).total - orcamentoDaObra(itens, contexto).total;
  return {
    revisao: {
      ...revisao, mudancas: aplicada.mudancas, situacao: 'aprovada', impacto,
      decididaEm: opcoes.agora, atualizadoEm: opcoes.agora,
    },
    itens: aplicada.itens,
    ignoradas: aplicada.ignoradas,
  };
}

/**
 * Recusa uma revisão publicada, com o motivo. Nenhum item muda; a revisão fica no histórico.
 * @param {Revisao} revisao
 * @param {string} motivo
 * @param {{agora: string}} opcoes
 * @returns {Revisao}
 */
export function recusarRevisao(revisao, motivo, opcoes) {
  if (revisao.situacao !== 'publicada') throw new Error('só revisão publicada pode ser recusada');
  const texto = String(motivo ?? '').trim();
  if (texto === '') throw new Error('diga o motivo da recusa');
  return { ...revisao, situacao: 'recusada', motivo: texto, decididaEm: opcoes.agora, atualizadoEm: opcoes.agora };
}

/**
 * Ajuste de quantidade feito à mão: vira revisão do próprio autor, com tipo 'ajuste' e sem
 * ocupar número (numero: null), vale na hora, e o item continua "estimado".
 * Só vale para item "estimado": item "confirmado" só muda por nova revisão de profissional.
 * @throws {Error} quantidade inválida, ou item confirmado
 * @param {{item: Item, quantidade: number, autor: string, autorNome: string, revisoes: Revisao[],
 *   itens: Item[], novoId: () => string, agora: string}} dados
 * @param {ContextoDePreco} contexto
 * @returns {{revisao: Revisao, itens: Item[]}}
 */
export function ajusteManual(dados, contexto) {
  const quantidade = Number(dados.quantidade);
  if (!Number.isFinite(quantidade) || quantidade < 0) throw new Error('quantidade inválida');
  if (dados.item?.origem === 'confirmado') throw new Error('item confirmado só muda por revisão de profissional');
  const disciplina = dados.item.disciplina || 'outras';
  const rascunho = {
    id: dados.novoId(),
    obra: dados.item.obra,
    disciplina,
    numero: null,
    autor: dados.autor,
    autorNome: dados.autorNome,
    tipo: 'ajuste',
    arquivo: null,
    mudancas: [mudancaAltera(dados.item, { quantidade })],
    impacto: 0,
    situacao: 'aprovada',
    motivo: '',
    publicadaEm: dados.agora,
    decididaEm: dados.agora,
    criadoEm: dados.agora,
  };
  const aplicada = aplicarMudancas(dados.itens, rascunho, { agora: dados.agora });
  const impacto = orcamentoDaObra(aplicada.itens, contexto).total - orcamentoDaObra(dados.itens, contexto).total;
  return { revisao: { ...rascunho, impacto }, itens: aplicada.itens };
}

/**
 * Quantidade já comprada de cada item, somando as linhas das compras registradas.
 * @param {Compra[]} compras
 * @returns {Record<string, number>}
 */
export function quantidadeComprada(compras) {
  const mapa = {};
  for (const compra of compras || []) {
    if (!vale(compra)) continue;
    for (const linha of compra.itens || []) {
      if (linha.item) mapa[linha.item] = (mapa[linha.item] ?? 0) + (Number(linha.quantidade) || 0);
    }
  }
  return mapa;
}

/** Os avisos que o titular vê antes de aprovar uma revisão. Nenhum deles impede aprovar. */
export const AVISOS_DE_REVISAO = Object.freeze(['ja-comprado', 'menor-que-comprado', 'pedido-em-aberto']);

/**
 * Avisos para a tela de aprovação. O titular ainda pode aprovar.
 * - 'ja-comprado': a mudança altera ou retira item que já tem compra registrada ("já comprado: 30 un");
 * - 'menor-que-comprado': a quantidade nova é menor que a comprada;
 * - 'pedido-em-aberto': o item retirado tem pedido em aberto (situação "pedido" ou "cotando").
 * @param {Revisao} revisao
 * @param {Compra[]} compras
 * @param {Item[]} itens
 * @param {Pedido[]} [pedidos] os pedidos da obra; sem eles, o aviso de pedido em aberto não sai
 * @returns {Array<{item: string, tipo: 'altera'|'retira', aviso: 'ja-comprado'|'menor-que-comprado'|'pedido-em-aberto',
 *   descricao: string, unidade: string, quantidadeComprada: number, quantidadeNova?: number, quantidadePedida?: number, texto: string}>}
 */
export function avisosDeItemComprado(revisao, compras, itens, pedidos) {
  const comprado = quantidadeComprada(compras);
  const pedido = {};
  for (const p of pedidos || []) {
    if (!vale(p) || !SITUACOES_EM_ABERTO.includes(p.situacao)) continue;
    for (const linha of p.itens || []) {
      if (linha.item) pedido[linha.item] = (pedido[linha.item] ?? 0) + (Number(linha.quantidade) || 0);
    }
  }
  const mapa = porId(itens);
  const avisos = [];
  for (const mudanca of revisao.mudancas || []) {
    if (mudanca.tipo !== 'altera' && mudanca.tipo !== 'retira') continue;
    const item = mapa.get(mudanca.item);
    const unidade = item?.unidade ?? mudanca.de?.unidade ?? '';
    const comum = {
      item: mudanca.item,
      tipo: mudanca.tipo,
      descricao: item?.descricao ?? mudanca.de?.descricao ?? '',
      unidade,
      quantidadeComprada: comprado[mudanca.item] ?? 0,
    };
    const medida = (quantidade) => `${formatarQuantidade(quantidade)} ${unidade}`.trim();
    if (comum.quantidadeComprada > 0) {
      avisos.push({ ...comum, aviso: 'ja-comprado', texto: `já comprado: ${medida(comum.quantidadeComprada)}` });
      const nova = mudanca.tipo === 'altera' ? mudanca.para?.quantidade : undefined;
      if (typeof nova === 'number' && Number.isFinite(nova) && nova < comum.quantidadeComprada - 1e-9) {
        avisos.push({
          ...comum,
          aviso: 'menor-que-comprado',
          quantidadeNova: nova,
          texto: `quantidade nova (${medida(nova)}) menor que a comprada (${medida(comum.quantidadeComprada)})`,
        });
      }
    }
    const emPedido = pedido[mudanca.item] ?? 0;
    if (mudanca.tipo === 'retira' && emPedido > 0) {
      avisos.push({ ...comum, aviso: 'pedido-em-aberto', quantidadePedida: emPedido, texto: `item retirado com pedido em aberto: ${medida(emPedido)}` });
    }
  }
  return avisos;
}

/**
 * O que o titular vê antes de decidir: o que entrou, saiu, mudou e foi confirmado,
 * com o valor de cada mudança e o impacto total (calculados com os itens e preços de agora).
 * @param {Revisao} revisao
 * @param {Item[]} itens
 * @param {ContextoDePreco} contexto
 * @param {Compra[]} [compras]
 * @param {Pedido[]} [pedidos] para o aviso de item retirado com pedido em aberto
 * @returns {{
 *   entrou: Array<{descricao: string, unidade: string, quantidade: number, valor: number|null}>,
 *   saiu: Array<{item: string, descricao: string, unidade: string, quantidade: number, valor: number|null}>,
 *   mudou: Array<{item: string, descricao: string, unidade: string, de: object, para: object, valor: number|null, semPreco: boolean}>,
 *   confirmou: Array<{item: string, descricao: string, unidade: string, quantidade: number}>,
 *   orcamentoAntes: number, orcamentoDepois: number, impacto: number,
 *   avisos: ReturnType<typeof avisosDeItemComprado>, exemplo: boolean
 * }}
 */
export function resumoDaRevisao(revisao, itens, contexto, compras, pedidos) {
  const antes = porId(itens);
  const simulados = simularRevisao(itens, revisao);
  const depois = porId(simulados);
  const valorDe = (item) => (item ? valorDoItem(item, contexto).valor : null);
  const entrou = [];
  const saiu = [];
  const mudou = [];
  const confirmou = [];
  for (const mudanca of revisao.mudancas || []) {
    const atual = antes.get(mudanca.item);
    if (mudanca.tipo === 'inclui') {
      const para = mudanca.para || {};
      const provisorio = { ...para, id: 'novo', ativo: true, precoInformado: null, categoria: para.categoria ?? 'material' };
      entrou.push({ descricao: para.descricao ?? '', unidade: para.unidade ?? '', quantidade: Number(para.quantidade) || 0, valor: valorDe(provisorio) });
    } else if (!atual || !itemAtivo(atual)) {
      // Item que já saiu da lista não muda (a tela conta essas mudanças como ignoradas).
      continue;
    } else if (mudanca.tipo === 'retira') {
      const valor = valorDe(atual);
      saiu.push({ item: atual.id, descricao: atual.descricao, unidade: atual.unidade, quantidade: atual.quantidade, valor: valor === null ? null : -valor });
    } else if (mudanca.tipo === 'altera') {
      const novo = depois.get(mudanca.item);
      const valorAntes = valorDe(atual);
      const valorDepois = valorDe(novo);
      // Depois da mudança o item fica sem preço de referência (produto novo fora da tabela): a linha não tem
      // valor ("sem preço de referência"), nunca "− R$ valor inteiro do item".
      const semPreco = valorDepois === null;
      mudou.push({
        item: atual.id,
        descricao: novo.descricao,
        unidade: novo.unidade,
        de: retrato(atual),
        para: retrato(novo),
        valor: semPreco ? null : valorDepois - (valorAntes ?? 0),
        semPreco,
      });
    } else if (mudanca.tipo === 'confirma') {
      confirmou.push({ item: atual.id, descricao: atual.descricao, unidade: atual.unidade, quantidade: atual.quantidade });
    }
  }
  const orcamentoAntes = orcamentoDaObra(itens, contexto).total;
  const orcamentoDepois = orcamentoDaObra(simulados, contexto).total;
  return {
    entrou,
    saiu,
    mudou,
    confirmou,
    orcamentoAntes,
    orcamentoDepois,
    impacto: orcamentoDepois - orcamentoAntes,
    avisos: avisosDeItemComprado(revisao, compras, itens, pedidos),
    exemplo: contexto?.exemplo !== false,
  };
}

// ───────────────────── Marco 5: o projeto do profissional e o ajuste pela planta ─────────────────────

/** Tira acento e caixa para comparar o nome da disciplina (as do pacote são texto livre). */
function semAcento(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** A disciplina é a de arquitetura (a fixa 'arquitetura' ou "Arquitetônico" do pacote)? */
export function ehDeArquitetura(disciplina) {
  return semAcento(disciplina).startsWith('arquitet');
}

/**
 * A revisão vira o projeto da obra quando aprovada: revisão de projeto (R01, R02…) com arquivo, da disciplina de
 * arquitetura ou marcada pelo profissional como "projeto da obra" (campo projetoDaObra: true).
 * @param {Revisao} r
 * @returns {boolean}
 */
export function viraProjetoDaObra(r) {
  return Boolean(r) && vale(r) && r.tipo === 'projeto' && Boolean(r.arquivo)
    && (ehDeArquitetura(r.disciplina) || r.projetoDaObra === true);
}

/**
 * O projeto da obra: a revisão aprovada mais nova que vira projeto (viraProjetoDaObra). Recusada, rascunho,
 * publicada sem decisão, ajuste e revisão sem arquivo nunca entram. Empate na data: o número maior, depois o id.
 * @param {Revisao[]} revisoes
 * @returns {{revisao: string, arquivo: string, autor: string, autorId: string|null, aprovadaEm: string|null,
 *   numero: number, rotulo: string, disciplina: string} | null}
 */
export function projetoDaObra(revisoes) {
  const aprovadas = (Array.isArray(revisoes) ? revisoes : []).filter((r) => viraProjetoDaObra(r) && r.situacao === 'aprovada');
  if (!aprovadas.length) return null;
  aprovadas.sort((a, b) => String(b.decididaEm || '').localeCompare(String(a.decididaEm || ''))
    || (Number(b.numero) || 0) - (Number(a.numero) || 0)
    || String(b.id).localeCompare(String(a.id)));
  const r = aprovadas[0];
  return {
    revisao: r.id,
    arquivo: r.arquivo,
    autor: r.autorNome || 'Sem nome',
    autorId: r.autor ?? null,
    aprovadaEm: r.decididaEm || null,
    numero: Number(r.numero) || 0,
    rotulo: nomeDaRevisao(r),
    disciplina: r.disciplina,
  };
}

/**
 * Ajuste de quantidade de vários itens de uma vez (ex.: "pela planta do app"): UMA revisão do autor, tipo 'ajuste',
 * sem número, aprovada na hora; a mesma regra do ajusteManual para cada item (só item "estimado"; ele continua
 * estimado). Quantidade igual à de agora não entra. A disciplina da revisão é a da maioria dos itens.
 * @throws {Error} lista vazia, item que não existe ou repetido, quantidade inválida, item confirmado, nada muda
 * @param {{itens: Item[], mudancas: Array<{item: string, quantidade: number}>, autor: string|null, autorNome: string,
 *   origem?: string, planta?: {opcao: string, assinatura: string, nome?: string}|null, novoId: () => string,
 *   agora: string}} dados
 * @param {ContextoDePreco} contexto
 * @returns {{revisao: Revisao, itens: Item[]}}
 */
export function ajusteManualDeVarios(dados, contexto) {
  const lista = Array.isArray(dados.mudancas) ? dados.mudancas : [];
  if (!lista.length) throw new Error('nenhuma quantidade para ajustar');
  const mapa = porId((dados.itens || []).filter(vale));
  const vistos = new Set();
  const mudancas = [];
  const disciplinas = new Map();
  let obra = null;
  for (const m of lista) {
    const item = mapa.get(m && m.item);
    if (!item || !itemAtivo(item)) throw new Error('item não encontrado');
    if (vistos.has(item.id)) throw new Error('item repetido');
    vistos.add(item.id);
    const quantidade = Number(m.quantidade);
    if (!Number.isFinite(quantidade) || quantidade < 0) throw new Error('quantidade inválida');
    if (item.origem === 'confirmado') throw new Error('item confirmado só muda por revisão de profissional');
    if (Math.abs(quantidade - (Number(item.quantidade) || 0)) < 1e-9) continue;
    obra = obra ?? item.obra;
    const disciplina = item.disciplina || 'outras';
    disciplinas.set(disciplina, (disciplinas.get(disciplina) || 0) + 1);
    mudancas.push(mudancaAltera(item, { quantidade }));
  }
  if (!mudancas.length) throw new Error('nenhuma quantidade muda');
  const [disciplina] = [...disciplinas.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const rascunho = {
    id: dados.novoId(), obra, disciplina, numero: null, autor: dados.autor ?? null, autorNome: dados.autorNome || 'Sem nome',
    tipo: 'ajuste', arquivo: null, mudancas, impacto: 0, situacao: 'aprovada', motivo: '',
    publicadaEm: dados.agora, decididaEm: dados.agora, criadoEm: dados.agora,
  };
  if (dados.origem) rascunho.origem = String(dados.origem);
  if (dados.planta && typeof dados.planta === 'object') {
    rascunho.planta = {
      opcao: String(dados.planta.opcao ?? ''),
      assinatura: String(dados.planta.assinatura ?? ''),
      nome: String(dados.planta.nome ?? ''),
    };
  }
  const aplicada = aplicarMudancas(dados.itens, rascunho, { agora: dados.agora });
  const impacto = orcamentoDaObra(aplicada.itens, contexto).total - orcamentoDaObra(dados.itens, contexto).total;
  return { revisao: { ...rascunho, impacto }, itens: aplicada.itens };
}
