// Pedido escrito à mão (seção 6.1: "por texto digitado"): número, unidade e nome do item.
// "preciso de 10 sacos de cimento para amanhã, 2 m³ de areia" vira duas linhas de pedido.
// O nome é procurado na lista da obra; o que não bate entra como item fora da lista da obra.
// Regra pura: não lê relógio nem banco (o dia de hoje vem de quem chama).

import { normalizar, itemAtivo } from '../../nucleo/modelo.js';
import { lerQuantidade } from '../../nucleo/dinheiro.js';
import { ehDia, somarDias } from '../../nucleo/datas.js';

/** Unidade escrita (sem acento) → unidade guardada. */
const UNIDADES = Object.freeze({
  saco: 'saco', sacos: 'saco', sc: 'saco',
  m3: 'm³', 'm³': 'm³', metro3: 'm³',
  m2: 'm²', 'm²': 'm²', metro2: 'm²',
  m: 'm', metro: 'm', metros: 'm', ml: 'm',
  kg: 'kg', quilo: 'kg', quilos: 'kg', kilo: 'kg', kilos: 'kg',
  t: 't', tonelada: 't', toneladas: 't',
  un: 'un', und: 'un', unidade: 'un', unidades: 'un', peca: 'un', pecas: 'un',
  barra: 'barra', barras: 'barra',
  lata: 'lata', latas: 'lata',
  galao: 'galão', galoes: 'galão',
  balde: 'balde', baldes: 'balde',
  rolo: 'rolo', rolos: 'rolo',
  caixa: 'caixa', caixas: 'caixa',
  pacote: 'pacote', pacotes: 'pacote',
  milheiro: 'milheiro', milheiros: 'milheiro',
  l: 'l', litro: 'l', litros: 'l',
  tubo: 'tubo', tubos: 'tubo',
  dia: 'dia', dias: 'dia',
});

const PALAVRAS_VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'para', 'pra', 'com', 'um', 'uma', 'o', 'a', 'os', 'as', 'no', 'na']);

// Pedaços do texto que não são item: pedidos de cortesia e a data.
const ENFEITES = /\b(?:por favor|preciso de|preciso|precisamos de|precisamos|quero|queria|manda|mandar|me v[eê]|faltou|falta|acabou)\b/gi;

function tokens(texto) {
  return normalizar(texto).split(/[^a-z0-9³²]+/).filter((t) => t && !PALAVRAS_VAZIAS.has(t));
}

function singular(t) {
  if (t.length > 4 && t.endsWith('oes')) return `${t.slice(0, -3)}ao`;
  if (t.length > 3 && t.endsWith('s')) return t.slice(0, -1);
  return t;
}

/**
 * Item da lista que mais combina com o nome escrito. Precisa bater pelo menos metade das palavras.
 * @returns {object|null}
 */
export function acharItemPeloNome(nome, itens) {
  const procura = tokens(nome).filter((t) => t.length >= 3).map(singular);
  if (!procura.length) return null;
  let melhor = null;
  let melhorNota = 0;
  for (const item of itens || []) {
    if (!itemAtivo(item)) continue;
    const doItem = new Set(tokens(`${item.descricao || ''} ${item.codigo || ''}`).map(singular));
    const nota = procura.filter((t) => doItem.has(t)).length;
    if (nota === 0) continue;
    const comeca = normalizar(item.descricao || '').startsWith(procura[0]) ? 0.5 : 0;
    const material = item.categoria === 'mao-de-obra' ? 0 : 0.25;
    const total = nota + comeca + material;
    // Empate: a descrição mais curta e, com a mesma descrição (o mesmo material em outra etapa), a maior quantidade.
    const curta = String(item.descricao || '').length - String((melhor && melhor.descricao) || '').length;
    const maior = (Number(item.quantidade) || 0) > (Number(melhor && melhor.quantidade) || 0);
    if (total > melhorNota || (total === melhorNota && melhor && (curta < 0 || (curta === 0 && maior)))) {
      melhor = item;
      melhorNota = total;
    }
  }
  if (!melhor) return null;
  const bateram = Math.floor(melhorNota);
  return bateram * 2 >= procura.length ? melhor : null;
}

/** Data escrita no pedido: hoje/urgente, amanhã, depois de amanhã, dd/mm ou dd/mm/aaaa. */
function lerQuando(texto, hoje) {
  const t = normalizar(texto);
  const urgente = /\burgente\b/.test(t) || /\b(?:para|pra) hoje\b/.test(t) || /\bhoje\b/.test(t);
  let paraQuando = null;
  if (ehDia(hoje)) {
    if (/\bdepois de amanha\b/.test(t)) paraQuando = somarDias(hoje, 2);
    else if (/\bamanha\b/.test(t)) paraQuando = somarDias(hoje, 1);
    else if (urgente) paraQuando = hoje;
    const m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
    if (m) {
      const ano = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : hoje.slice(0, 4);
      const dia = `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      if (ehDia(dia)) paraQuando = dia;
    }
  }
  return { urgente, paraQuando };
}

function tirarDatas(texto) {
  return texto
    .replace(/\b(?:para|pra|até|ate)?\s*(?:depois de\s+)?amanh[aã]\b/gi, ' ')
    .replace(/\b(?:para|pra)?\s*hoje\b/gi, ' ')
    .replace(/\burgente:?/gi, ' ')
    .replace(/\b(?:para|pra|até|ate)?\s*(?:o dia\s+)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/gi, ' ');
}

/**
 * Lê um pedido escrito.
 * @param {string} texto
 * @param {object[]} itens itens da obra
 * @param {string} hoje 'AAAA-MM-DD'
 * @returns {{linhas: Array<{item: string|null, codigo: string, descricao: string, unidade: string, quantidade: number,
 *   foraDaLista: boolean}>, urgente: boolean, paraQuando: string|null, naoEntendi: string[]}}
 *   naoEntendi: pedaços sem número (a pessoa corrige)
 */
export function lerPedidoEscrito(texto, itens, hoje) {
  const original = String(texto ?? '').slice(0, 1000);
  const quando = lerQuando(original, hoje);
  const semData = tirarDatas(original).replace(ENFEITES, ' ');
  // Separa por vírgula, ponto e vírgula, quebra de linha e " e " seguido de número ("10 sacos de cimento e 2 m³ de areia").
  const partes = semData.split(/[,;\n]+|\s+e\s+(?=\d)/i).map((p) => p.trim()).filter(Boolean);
  const linhas = [];
  const naoEntendi = [];
  for (const parte of partes) {
    const m = /(\d+(?:[.,]\d+)?)\s*([^\s\d]+)?\s*(.*)$/u.exec(parte);
    if (!m) {
      if (tokens(parte).length) naoEntendi.push(parte);
      continue;
    }
    const quantidade = lerQuantidade(m[1]);
    if (quantidade === null || quantidade <= 0) {
      naoEntendi.push(parte);
      continue;
    }
    let unidadeEscrita = '';
    let nome = `${m[2] || ''} ${m[3] || ''}`.trim();
    const chave = normalizar(m[2] || '').replace(/[.:]$/, '');
    if (m[2] && Object.hasOwn(UNIDADES, chave)) {
      unidadeEscrita = UNIDADES[chave];
      nome = (m[3] || '').trim();
    }
    nome = nome.replace(/^(?:de|do|da|dos|das)\s+/i, '').replace(/\s+/g, ' ').trim();
    if (!nome) {
      naoEntendi.push(parte);
      continue;
    }
    const item = acharItemPeloNome(nome, itens);
    if (item) {
      linhas.push({ item: item.id, codigo: item.codigo || '', descricao: item.descricao || nome, unidade: item.unidade || unidadeEscrita, quantidade, foraDaLista: false });
    } else {
      const descricao = nome.charAt(0).toUpperCase() + nome.slice(1);
      linhas.push({ item: null, codigo: '', descricao: descricao.slice(0, 120), unidade: unidadeEscrita || 'un', quantidade, foraDaLista: true });
    }
  }
  return { linhas, urgente: quando.urgente, paraQuando: quando.paraQuando, naoEntendi };
}
