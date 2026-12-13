// Quadro de esquadrias do estudo (parte 3 do 3D, "desenhos do estudo"): as portas, os portões e as janelas da planta
// escolhida, agrupados pelo tamanho, com um código (P1, PT1, J1...). O MESMO código vai na planta (etiqueta ao lado do
// vão), nas fachadas e no quadro.
//
// Regra pura: sem tela, sem banco, sem relógio. A altura do vão é a mesma do 3D (js/nucleo/planta-3d.js, maquete):
// porta do piso até a altura dela; janela do peitoril até o peitoril mais a altura; nos dois, no máximo o pé-direito
// menos a verga de 10 cm (REFERENCIAS_3D.verga).
//
// Unidades: centímetros.

import { REFERENCIAS_3D } from './planta-3d.js';

/** Os tipos do quadro, na ordem dele: o prefixo do código e o nome na tabela. */
export const TIPOS_DE_ESQUADRIA = Object.freeze({
  porta: Object.freeze({ prefixo: 'P', nome: 'Porta de abrir' }),
  portao: Object.freeze({ prefixo: 'PT', nome: 'Portão' }),
  janela: Object.freeze({ prefixo: 'J', nome: 'Janela' }),
  alta: Object.freeze({ prefixo: 'JA', nome: 'Janela alta' }),
});
const ORDEM = Object.freeze(['porta', 'portao', 'janela', 'alta']);

const numero = (v, padrao) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : padrao;
};

/**
 * A altura do vão como o 3D desenha (z a partir do piso do pavimento), ou null quando não cabe.
 * @param {object} item a porta ou a janela da planta
 * @param {'porta'|'janela'} qual
 * @param {number} pe o pé-direito (cm)
 * @returns {{z1: number, z2: number}|null}
 */
export function alturaDoVao(item, qual, pe) {
  const teto = numero(pe, 280) - REFERENCIAS_3D.verga;
  if (qual === 'porta') {
    const alto = Math.min(Math.max(0, Math.round(numero(item && item.altura, 210)) || 210), teto);
    return alto > 0 ? { z1: 0, z2: alto } : null;
  }
  const peitoril = Math.max(0, Math.round(numero(item && item.peitoril, 100)));
  const topo = Math.min(peitoril + (Math.max(0, Math.round(numero(item && item.altura, 100))) || 100), teto);
  return topo > peitoril ? { z1: peitoril, z2: topo } : null;
}

/** O tipo da esquadria no quadro ('vao' não é esquadria: é passagem sem folha). */
export function tipoDaEsquadria(item, qual) {
  if (qual === 'janela') return item && item.alta ? 'alta' : 'janela';
  if (!item || item.tipo === 'vao') return null;
  return item.tipo === 'portao' ? 'portao' : 'porta';
}

/** A chave de uma abertura de um pavimento (o mapa de códigos usa). */
export function chaveDaAbertura(pavimento, id) {
  return `${pavimento}:${id}`;
}

function nomeDoComodo(pav, id) {
  if (!id || id === 'fora') return null;
  const c = (pav.comodos || []).find((x) => x && String(x.id) === String(id));
  return c && c.nome ? String(c.nome) : null;
}

/** Onde fica a abertura: a janela, no cômodo dela; a porta, no cômodo para onde abre (ou o primeiro de dentro). */
function ondeFica(pav, item, qual) {
  if (qual === 'janela') return nomeDoComodo(pav, item.comodo);
  const lista = [item.abreParaDentroDe, ...(Array.isArray(item.entre) ? item.entre : [])];
  for (const id of lista) {
    const nome = nomeDoComodo(pav, id);
    if (nome) return nome;
  }
  return null;
}

/**
 * O quadro de esquadrias da opção de planta.
 * @param {object} opcao a opção escolhida (gerarPlantas)
 * @param {{peDireito?: number}} [o] o pé-direito do 3D (sem ele, o da opção)
 * @returns {{linhas: Array<{codigo: string, tipo: string, nome: string, largura: number, altura: number,
 *   peitoril: number|null, quantidade: number, comodos: string[], pavimentos: string[]}>,
 *   codigos: Record<string, string>, passagens: number}}
 *   codigos: chaveDaAbertura(pavimento, id) → código; passagens: os vãos sem folha (fora do quadro)
 */
export function quadroDeEsquadrias(opcao, o = {}) {
  const pavs = opcao && Array.isArray(opcao.pavimentos) ? opcao.pavimentos : [];
  const pe = numero(o.peDireito, numero(opcao && opcao.peDireito, 280));
  const grupos = new Map();
  let passagens = 0;
  pavs.forEach((pav, k) => {
    const itens = [
      ...(Array.isArray(pav.portas) ? pav.portas : []).map((item) => ({ item, qual: 'porta' })),
      ...(Array.isArray(pav.janelas) ? pav.janelas : []).map((item) => ({ item, qual: 'janela' })),
    ];
    for (const { item, qual } of itens) {
      if (!item || typeof item !== 'object') continue;
      const tipo = tipoDaEsquadria(item, qual);
      if (!tipo) {
        passagens += 1;
        continue;
      }
      const vao = alturaDoVao(item, qual, pe);
      if (!vao) continue;
      const largura = Math.round(numero(item.largura, 0));
      if (!(largura > 0)) continue;
      const altura = vao.z2 - vao.z1;
      const peitoril = qual === 'janela' ? vao.z1 : null;
      const chave = `${tipo}|${largura}|${altura}|${peitoril ?? ''}`;
      if (!grupos.has(chave)) grupos.set(chave, { tipo, largura, altura, peitoril, quantidade: 0, comodos: [], pavimentos: [], aberturas: [] });
      const g = grupos.get(chave);
      g.quantidade += 1;
      const onde = ondeFica(pav, item, qual);
      if (onde && !g.comodos.includes(onde)) g.comodos.push(onde);
      const andar = String(pav.nome || `Pavimento ${k + 1}`);
      if (!g.pavimentos.includes(andar)) g.pavimentos.push(andar);
      g.aberturas.push(chaveDaAbertura(k, item.id));
    }
  });
  const ordenados = [...grupos.values()].sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo)
    || b.largura - a.largura || b.altura - a.altura || (a.peitoril ?? 0) - (b.peitoril ?? 0));
  const contagem = {};
  const codigos = {};
  const linhas = ordenados.map((g) => {
    contagem[g.tipo] = (contagem[g.tipo] || 0) + 1;
    const codigo = `${TIPOS_DE_ESQUADRIA[g.tipo].prefixo}${contagem[g.tipo]}`;
    for (const a of g.aberturas) codigos[a] = codigo;
    return {
      codigo, tipo: g.tipo, nome: TIPOS_DE_ESQUADRIA[g.tipo].nome, largura: g.largura, altura: g.altura, peitoril: g.peitoril,
      quantidade: g.quantidade, comodos: g.comodos, pavimentos: g.pavimentos,
    };
  });
  return { linhas, codigos, passagens };
}
