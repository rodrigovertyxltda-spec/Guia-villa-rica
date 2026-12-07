// Catálogo de materiais (dados/materiais.json): achar o material que a pessoa quis dizer no pedido.
// "três sacos de cimento", "ferro de três oitavos", "cano de vinte e cinco", "fio dois e meio", "caixinha 4x2"
// viram o material padrão do catálogo, com a confiança da leitura (0 a 1).
//
// A leitura tira acento, entende singular e plural, números por extenso ("vinte e cinco", "dois e meio", "mil"),
// frações de polegada faladas ("três oitavos", "cinco dezesseis avos", "meia polegada", "três quartos"),
// medidas como "14 x 19 x 39" e "2,5 mm²", e tira a quantidade e a unidade do começo ("10 sacos de ...").
// Erro pequeno de digitação ("cimeto") ainda casa, com confiança menor.
//
// Regra pura: não lê banco, rede nem tela; o catálogo vem de quem chama. Roda também no Node.

import { normalizar } from './modelo.js';
import { formatarQuantidade } from './dinheiro.js';

/** Categorias do catálogo, na ordem da tela. */
export const CATEGORIAS_DE_MATERIAL = Object.freeze([
  'basico', 'estrutura', 'alvenaria', 'hidraulica', 'eletrica', 'cobertura', 'acabamento', 'pintura', 'ferragens', 'loucas-e-metais',
]);

/** Abaixo disso, a leitura não escolhe material (devolve material null e as alternativas). */
export const CONFIANCA_MINIMA = 0.55;

/**
 * @typedef {{
 *   id: string, nome: string, categoria: string, grupo: string, unidade: string, embalagem: string,
 *   conteudo?: {quantidade: number, unidade: string}, insumo: string|null, fator?: number,
 *   sinonimos?: string[], regionais?: string[],
 * }} Material
 * @typedef {{materiais: Material[]}|Material[]} Catalogo
 */

// ───────────────────────── números falados ─────────────────────────

const VALOR = Object.freeze({
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16,
  dezessete: 17, dezassete: 17, dezoito: 18, dezenove: 19, dezanove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700,
  oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
});

function ordem(valor) {
  if (valor >= 100) return 3;
  if (valor >= 10) return 2;
  return 1;
}

// "vinte e cinco" → 25; "dois mil" → 2000; "cinco dezesseis" fica 5 e 16 (a ordem não desce).
function numerosPorExtenso(palavras) {
  const saida = [];
  let i = 0;
  while (i < palavras.length) {
    const p = palavras[i];
    if (!Object.hasOwn(VALOR, p) && p !== 'mil') {
      saida.push(p);
      i += 1;
      continue;
    }
    let total = 0;
    let parcial = 0;
    let ultima = null;
    let j = i;
    let usou = false;
    while (j < palavras.length) {
      const atual = palavras[j];
      if (atual === 'mil') {
        total += (parcial || 1) * 1000;
        parcial = 0;
        ultima = 'mil';
        usou = true;
        j += 1;
        continue;
      }
      if (atual === 'e' && usou && j + 1 < palavras.length && Object.hasOwn(VALOR, palavras[j + 1])) {
        const seguinte = ordem(VALOR[palavras[j + 1]]);
        if (ultima === 'mil' || seguinte < ultima) {
          j += 1;
          continue;
        }
        break;
      }
      if (!Object.hasOwn(VALOR, atual)) break;
      const o = ordem(VALOR[atual]);
      if (ultima !== null && ultima !== 'mil' && o >= ultima) break;
      parcial += VALOR[atual];
      ultima = o;
      usou = true;
      j += 1;
    }
    saida.push(String(total + parcial));
    i = j;
  }
  return saida;
}

// Número escrito → forma única ("2,50" → "2.5", "1.000" → "1000", "8.0" → "8").
function numeroCanonico(texto) {
  const n = Number(texto);
  return Number.isFinite(n) ? String(n) : texto;
}

const UNIDADES_DE_MEDIDA = new Set([
  'mm', 'cm', 'm', 'mt', 'mts', 'metro', 'metros', 'metroquadrado', 'metrocubico', 'milimetro', 'milimetros',
  'centimetro', 'centimetros', 'kg', 'g', 'gr', 'grama', 'gramas',
  'l', 'lt', 'lts', 'litro', 'litros', 'ml', 'pol', 'polegada', 'polegadas', 'a', 'amp', 'ampere', 'amperes',
  'w', 'watt', 'watts', 'v', 'volt', 'volts', 't',
]);

const PALAVRAS_VAZIAS = new Set([
  'de', 'do', 'da', 'dos', 'das', 'd', 'p', 'pra', 'pro', 'para', 'com', 'e', 'o', 'os', 'as', 'um', 'uma', 'uns',
  'umas', 'em', 'no', 'na', 'nos', 'nas', 'tipo', 'modelo', 'ou', 'por', 'sem', 'que', 'mais', 'tambem', 'so',
  'quero', 'queria', 'preciso', 'precisa', 'precisamos', 'manda', 'mande', 'mandar', 'traz', 'traga', 'trazer',
  'comprar', 'compra', 'pedir', 'favor', 'urgente', 'hoje', 'amanha', 'ai', 'la', 'ja', 'aquele', 'aquela', 'esse', 'essa',
]);

// Unidades de compra que podem vir antes do nome ("10 sacos de cimento"), já no singular.
const UNIDADES_DE_COMPRA = new Set([
  'saco', 'saca', 'metrocubico', 'metroquadrado', 'm', 'metro', 'mt', 'kg', 'quilo', 'kilo', 't', 'tonelada', 'l', 'litro',
  'barra', 'vara', 'lata', 'galao', 'balde', 'rolo', 'caixa', 'pacote', 'milheiro', 'tubo', 'dia', 'caminhao', 'carrada',
  'un', 'unidade', 'peca', 'pc', 'duzia', 'cento', 'jogo', 'par', 'folha', 'chapa', 'kit', 'frasco', 'bisnaga',
]);

// Unidade de compra lida → a unidade guardada no catálogo.
const UNIDADE_GUARDADA = Object.freeze({
  metrocubico: 'm³', metroquadrado: 'm²', metro: 'm', mt: 'm', quilo: 'kg', kilo: 'kg', tonelada: 't', litro: 'l',
  vara: 'barra', saca: 'saco', unidade: 'un', peca: 'un', pc: 'un', caminhao: 'caminhão', galao: 'galão',
});

const SINGULAR_ESPECIAL = Object.freeze({ pas: 'pa', pes: 'pe', gases: 'gas', lapis: 'lapis', mes: 'mes', tres: 'tres' });

/** Palavra no singular (a mesma regra dos dois lados: do pedido e do catálogo). */
function singular(p) {
  if (Object.hasOwn(SINGULAR_ESPECIAL, p)) return SINGULAR_ESPECIAL[p];
  if (p.length <= 3 || /\d/.test(p)) return p;
  if (p.endsWith('oes') || p.endsWith('aes')) return `${p.slice(0, -3)}ao`;
  if (p.endsWith('ais')) return `${p.slice(0, -3)}al`;
  if (p.endsWith('eis')) return `${p.slice(0, -3)}el`;
  if (p.endsWith('ois')) return `${p.slice(0, -3)}ol`;
  if (p.endsWith('ns')) return `${p.slice(0, -2)}m`;
  if (p.endsWith('res') || p.endsWith('zes')) return p.slice(0, -2);
  if (p.endsWith('s') && !p.endsWith('ss')) return p.slice(0, -1);
  return p;
}

const FRACOES = Object.freeze({ oitavo: 8, dezesseis: 16, quarto: 4 });

/**
 * Texto do pedido ou do catálogo → palavras comparáveis (sem acento, no singular, números em algarismos).
 * @param {string} texto
 * @returns {{palavras: string[], unidadeLida: string}}
 */
export function palavrasDoMaterial(texto) {
  let t = normalizar(texto)
    .replace(/[’'`´-]/g, ' ')
    .replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2') // 1.000 → 1000
    .replace(/(\d),(\d)/g, '$1.$2') // 2,5 → 2.5
    .replace(/(\d)\s*mm\s*[²2]/g, '$1 mm ')
    .replace(/(\d)\s*m\s*²|(\d)\s*m2\b/g, (m, a, b) => `${a ?? b} metroquadrado `)
    .replace(/(\d)\s*m\s*³|(\d)\s*m3\b/g, (m, a, b) => `${a ?? b} metrocubico `)
    .replace(/\bm²|\bm2\b|\bmetros? quadrados?\b/g, ' metroquadrado ')
    .replace(/\bm³|\bm3\b|\bmetros? cubicos?\b/g, ' metrocubico ')
    .replace(/"/g, ' pol ')
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, '$1x') // 14 x 19 x 39 → 14x19x39
    .replace(/([a-z]+)(\d)/g, (m, letras, d, onde, tudo) => (letras === 'x' && /\d/.test(tudo[onde - 1] || '') ? m : `${letras} ${d}`)) // ac3 → ac 3
    .replace(/(\d)([a-wyz])/g, '$1 $2'); // 10mm → 10 mm (o x fica junto: 4x2)
  let palavras = t.split(/[^a-z0-9./]+/).map((p) => p.replace(/^[./]+|[./]+$/g, '')).filter(Boolean);
  palavras = numerosPorExtenso(palavras);

  // meio, meia, frações e polegadas
  const juntas = [];
  for (let i = 0; i < palavras.length; i += 1) {
    const p = palavras[i];
    const seguinte = palavras[i + 1];
    const depois = palavras[i + 2];
    const anterior = juntas[juntas.length - 1];
    const ehNumero = (x) => typeof x === 'string' && /^\d+(\.\d+)?$/.test(x);
    // "dois e meio" → 2.5; "1 polegada e meia" → 1-1/2
    if (ehNumero(p) && seguinte === 'e' && (depois === 'meio' || depois === 'meia')) {
      const polegada = palavras[i + 3] === 'polegada' || palavras[i + 3] === 'polegadas';
      juntas.push(polegada ? `${numeroCanonico(p)}-1/2` : String(Number(p) + 0.5));
      i += 2;
      continue;
    }
    if (ehNumero(p) && (seguinte === 'polegada' || seguinte === 'polegadas') && depois === 'e' && (palavras[i + 3] === 'meia' || palavras[i + 3] === 'meio')) {
      juntas.push(`${numeroCanonico(p)}-1/2`);
      i += 3;
      continue;
    }
    // "3 oitavos" → 3/8; "5 dezesseis avos" → 5/16; "3 quartos" → 3/4
    const fracao = seguinte && FRACOES[singular(seguinte)];
    if (ehNumero(p) && Number.isInteger(Number(p)) && fracao && Number(p) < fracao) {
      juntas.push(`${Number(p)}/${fracao}`);
      i += 1;
      if (palavras[i + 1] === 'avos' || palavras[i + 1] === 'avo') i += 1;
      continue;
    }
    if (ehNumero(p) && seguinte === '16' && (depois === 'avos' || depois === 'avo')) {
      juntas.push(`${Number(p)}/16`);
      i += 2;
      continue;
    }
    // "1 1/2" → 1-1/2
    if (ehNumero(p) && Number.isInteger(Number(p)) && typeof seguinte === 'string' && /^\d+\/\d+$/.test(seguinte)) {
      juntas.push(`${Number(p)}-${seguinte}`);
      i += 1;
      continue;
    }
    // "meia polegada" → 1/2; "registro de meia" → registro 1/2
    if ((p === 'meia' || p === 'meio') && (seguinte === 'polegada' || seguinte === 'polegadas' || (seguinte === undefined && (anterior === 'de' || anterior === 'da')))) {
      juntas.push('1/2');
      continue;
    }
    juntas.push(p);
  }

  // números na forma única
  palavras = juntas.map((p) => {
    if (/^\d+(\.\d+)?$/.test(p)) return numeroCanonico(p);
    if (/^\d+(\.\d+)?(x\d+(\.\d+)?)+$/.test(p)) return p.split('x').map(numeroCanonico).join('x');
    return p;
  });

  // quantidade e unidade no começo: "10 sacos de cimento", "meio metro de areia", "uma duzia de joelhos"
  let unidadeLida = '';
  const ehQuantidade = (p) => /^\d+(\.\d+)?$/.test(p) || p === 'meio' || p === 'meia';
  if (palavras.length > 1 && ehQuantidade(palavras[0])) {
    const unidade = singular(palavras[1]);
    if (UNIDADES_DE_COMPRA.has(unidade) && palavras.length > 2) {
      unidadeLida = UNIDADE_GUARDADA[unidade] ?? unidade;
      palavras = palavras.slice(2);
    } else if (/^\d/.test(palavras[0]) && /^[a-z]{3,}$/.test(palavras[1]) && !UNIDADES_DE_MEDIDA.has(palavras[1])) {
      palavras = palavras.slice(1);
    }
  }

  const finais = [];
  for (const p of palavras) {
    if (PALAVRAS_VAZIAS.has(p) || UNIDADES_DE_MEDIDA.has(p) || p === 'avos' || p === 'avo') continue;
    const s = singular(p);
    if (!finais.includes(s)) finais.push(s);
  }
  return { palavras: finais, unidadeLida };
}

// ───────────────────────── comparação ─────────────────────────

const ehNumeroDaPalavra = (p) => /\d/.test(p);

// Distância de edição pequena (para erro de digitação). Para no limite.
function distancia(a, b, limite) {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j += 1) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      atual[j] = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + custo);
      if (atual[j] < menor) menor = atual[j];
    }
    if (menor > limite) return limite + 1;
    anterior = atual;
  }
  return anterior[b.length];
}

// Palavras certas do dia a dia que ficam a uma letra de um material e nunca são erro de digitação dele: "vídeo" não é
// "vidro" (achado da conferência da junção A2, 07/12/2026: "chamar um engenheiro por vídeo" virava 1 m² de vidro).
const NAO_SAO_ERRO = new Set(['video', 'videos']);

// Quanto a palavra do catálogo bate com uma do pedido: 1 igual, 0,85 ou 0,75 com erro pequeno, 0 não bate.
// Palavra do pedido que existe no catálogo não é erro de digitação ("tela" não vira "telha").
function bate(palavra, pedido, vocabulario) {
  if (pedido.includes(palavra)) return 1;
  if (ehNumeroDaPalavra(palavra) || palavra.length < 5) return 0;
  let melhor = 0;
  for (const p of pedido) {
    if (ehNumeroDaPalavra(p) || p.length < 4 || vocabulario.has(p) || NAO_SAO_ERRO.has(p)) continue;
    const limite = palavra.length >= 8 ? 2 : 1;
    const d = distancia(palavra, p, limite);
    if (d > limite) continue;
    if (d === 1) melhor = Math.max(melhor, 0.85);
    else if (d === 2) melhor = Math.max(melhor, 0.75);
  }
  return melhor;
}

function notaDaVariante(variante, pedido, vocabulario) {
  if (!variante.length || !pedido.length) return 0;
  const numerosV = variante.filter(ehNumeroDaPalavra);
  const numerosP = pedido.filter(ehNumeroDaPalavra);
  // medida que não bate (cano 25 x cano 32): não é este
  if (numerosV.length && numerosP.length && !numerosV.some((n) => numerosP.includes(n))) return 0;
  let achado = 0;
  let peso = 0;
  let palavraBateu = false;
  const cobertas = new Set();
  for (const v of variante) {
    const w = ehNumeroDaPalavra(v) ? 1.5 : 1;
    peso += w;
    const b = bate(v, pedido, vocabulario);
    achado += w * b;
    if (b > 0 && !ehNumeroDaPalavra(v)) palavraBateu = true;
    if (b > 0) {
      if (pedido.includes(v)) cobertas.add(v);
      else for (const p of pedido) if (!ehNumeroDaPalavra(p) && bate(v, [p], vocabulario) > 0) cobertas.add(p);
    }
  }
  if (!palavraBateu) return 0;
  const recall = achado / peso;
  let pesoPedido = 0;
  let pesoCoberto = 0;
  for (const p of pedido) {
    const w = ehNumeroDaPalavra(p) ? 0.5 : 1;
    pesoPedido += w;
    if (cobertas.has(p)) pesoCoberto += w;
  }
  const precisao = pesoPedido ? pesoCoberto / pesoPedido : 0;
  let nota = 0.65 * recall + 0.35 * precisao;
  const faltaNumero = numerosV.some((n) => !numerosP.includes(n));
  const sobraNumero = numerosP.some((n) => !numerosV.includes(n));
  if (faltaNumero && sobraNumero) nota *= 0.6;
  return nota;
}

const INDICES = new WeakMap();

function listaDoCatalogo(catalogo) {
  if (Array.isArray(catalogo)) return catalogo;
  return Array.isArray(catalogo?.materiais) ? catalogo.materiais : [];
}

function indiceDo(catalogo) {
  const chave = catalogo && typeof catalogo === 'object' ? catalogo : null;
  if (chave && INDICES.has(chave)) return INDICES.get(chave);
  const vocabulario = new Set();
  const lista = listaDoCatalogo(catalogo).filter((m) => m && typeof m.id === 'string').map((material) => {
    const textos = [material.nome, ...(material.sinonimos || []), ...(material.regionais || [])];
    const variantes = [];
    for (const texto of textos) {
      const { palavras } = palavrasDoMaterial(texto);
      if (palavras.length && !variantes.some((v) => v.join(' ') === palavras.join(' '))) variantes.push(palavras);
      for (const p of palavras) vocabulario.add(p);
    }
    return { material, variantes };
  });
  const indice = { lista, vocabulario };
  if (chave) INDICES.set(chave, indice);
  return indice;
}

function notasDoPedido(palavras, indice, unidadeLida) {
  return indice.lista.map(({ material, variantes }, posicao) => {
    let nota = 0;
    for (const v of variantes) nota = Math.max(nota, notaDaVariante(v, palavras, indice.vocabulario));
    const mesmaUnidade = unidadeLida && material.unidade === unidadeLida ? 1 : 0;
    return { material, nota, mesmaUnidade, posicao };
  }).filter((n) => n.nota > 0);
}

/**
 * Acha no catálogo o material que o texto quis dizer.
 * @param {string} texto o nome lido no pedido ("cano de vinte e cinco", "10 sacos de cimento", "ferro 3/8")
 * @param {Catalogo} catalogo dados/materiais.json (ou a lista de materiais)
 * @returns {{material: Material|null, confianca: number, alternativas: Array<{material: Material, confianca: number}>}}
 *   material null quando nada passa de CONFIANCA_MINIMA; confianca de 0 a 1 (duas casas)
 */
export function casarMaterial(texto, catalogo) {
  const vazio = { material: null, confianca: 0, alternativas: [] };
  if (typeof texto !== 'string' || !texto.trim()) return vazio;
  const indice = indiceDo(catalogo);
  if (!indice.lista.length) return vazio;
  const lido = palavrasDoMaterial(texto.slice(0, 200));
  const tentativas = [lido];
  // a unidade do começo também pode ser parte do nome ("2 rolos de pintura", "3 caixas de luz")
  const comUnidade = palavrasDoMaterial(texto.slice(0, 200).replace(/^\s*\S+\s+/, ''));
  if (lido.unidadeLida && comUnidade.palavras.join(' ') !== lido.palavras.join(' ')) tentativas.push({ ...comUnidade, unidadeLida: lido.unidadeLida });

  const melhores = new Map();
  for (const tentativa of tentativas) {
    if (!tentativa.palavras.length) continue;
    for (const n of notasDoPedido(tentativa.palavras, indice, tentativa.unidadeLida)) {
      const atual = melhores.get(n.material.id);
      if (!atual || n.nota > atual.nota || (n.nota === atual.nota && n.mesmaUnidade > atual.mesmaUnidade)) melhores.set(n.material.id, n);
    }
  }
  const ordem = [...melhores.values()].sort((a, b) => (b.nota - a.nota) || (b.mesmaUnidade - a.mesmaUnidade) || (a.posicao - b.posicao));
  if (!ordem.length) return vazio;
  const [primeiro, segundo] = ordem;
  let confianca = primeiro.nota;
  // empate com material de outro insumo: a leitura fica em dúvida
  if (segundo && primeiro.nota - segundo.nota < 0.02 && primeiro.mesmaUnidade === segundo.mesmaUnidade
    && (primeiro.material.insumo ?? primeiro.material.id) !== (segundo.material.insumo ?? segundo.material.id)) {
    confianca *= 0.85;
  }
  confianca = Math.round(Math.min(1, confianca) * 100) / 100;
  const alternativas = ordem.slice(1, 4).filter((n) => n.nota >= 0.5)
    .map((n) => ({ material: n.material, confianca: Math.round(n.nota * 100) / 100 }));
  if (confianca < CONFIANCA_MINIMA) {
    return { material: null, confianca, alternativas: ordem.slice(0, 3).filter((n) => n.nota >= 0.4).map((n) => ({ material: n.material, confianca: Math.round(n.nota * 100) / 100 })) };
  }
  return { material: primeiro.material, confianca, alternativas };
}

/**
 * Como o material é comprado: a unidade de compra, a embalagem e o que vem nela.
 * @param {Material|string} material o material, ou o id dele (com o catálogo)
 * @param {Catalogo} [catalogo]
 * @returns {{unidade: string, embalagem: string, conteudo: {quantidade: number, unidade: string}|null}|null}
 */
export function unidadeDaEmbalagem(material, catalogo) {
  const m = typeof material === 'string' ? listaDoCatalogo(catalogo).find((x) => x?.id === material) : material;
  if (!m || typeof m.unidade !== 'string') return null;
  const c = m.conteudo;
  return {
    unidade: m.unidade,
    embalagem: typeof m.embalagem === 'string' ? m.embalagem : '',
    conteudo: c && Number.isFinite(c.quantidade) && typeof c.unidade === 'string' ? { quantidade: c.quantidade, unidade: c.unidade } : null,
  };
}

/**
 * Quantidade de compra → quantidade do insumo da composição ("3 barras de ferro 3/8" → 22,2 kg de aço).
 * @param {Material} material
 * @param {number} quantidade na unidade de compra
 * @returns {{insumo: string, quantidade: number}|null} null quando o material não tem insumo
 */
export function quantidadeNoInsumo(material, quantidade) {
  if (!material?.insumo || !Number.isFinite(Number(quantidade))) return null;
  const fator = Number.isFinite(material.fator) && material.fator > 0 ? material.fator : 1;
  return { insumo: material.insumo, quantidade: Math.round(Number(quantidade) * fator * 1000) / 1000 };
}

// ───────────────────────── dados técnicos (só explicação) ─────────────────────────
// Campo opcional dadosTecnicos[] de cada material: consumo por m², peças por m², kg por metro, consumo por demão,
// medida. Cada dado traz a fonte (fonteId, o id da biblioteca dados/fontes.json, e onde, o capítulo ou a tabela).
// É só explicação na tela: nenhuma conta da obra lê estes números. Dado de estrutura (estrutural: true, e todo o
// aço) nunca mostra número: a tela explica o que é e manda conferir com o engenheiro.

/** Frase que fecha toda explicação de estrutura. */
export const CONFIRME_COM_O_ENGENHEIRO = 'Confirme com o engenheiro.';

/**
 * @typedef {{
 *   grandeza: string, valorMin?: number, valorMax?: number, valores?: number[], unidade?: string,
 *   condicao?: string, limiteDeReferencia?: string, estrutural?: boolean, fonteId: string, onde: string,
 * }} DadoTecnico
 */

/** Explicação (sem número) de cada grandeza de estrutura. Quem define o número é o projeto. */
export const EXPLICACAO_DE_ESTRUTURA = Object.freeze({
  'kg por metro': 'O peso por metro muda com a bitola (a grossura da barra) e serve para conferir barra e quilo no pedido de compra. Qual bitola e quanto vai na sua obra é o projeto que diz.',
  'kg por m²': 'O peso por m² da tela muda com a grossura do fio e o tamanho da malha. Qual tela vai em cada lugar é o projeto que diz.',
  'metros por kg': 'O arame recozido amarra as barras da armação. Quanto vai depende da armação que o projeto pede.',
  'comprimento além do vão': 'Verga e contraverga são pequenas vigas em cima e embaixo da janela e em cima da porta: seguram a parede e passam um pouco do vão para cada lado. Quanto passa e qual peça usar é o projeto que diz.',
  'altura da peça': 'A peça pronta tem a largura do bloco da parede. Em janela ou porta grande, ou parede muito alta, a peça é calculada como viga.',
  'peças por m²': 'A quantidade de blocos sai da medida do bloco com a junta. Numa parede que faz parte da estrutura, quem define bloco, armação e graute é o projeto.',
});

const EXPLICACAO_PADRAO_DE_ESTRUTURA = 'Este material faz parte da estrutura. Quem define a medida e a quantidade é o projeto.';
const ID_DE_FONTE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ehNumero = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const ehTexto = (v) => typeof v === 'string' && v.trim() !== '';

function dadoTecnicoValido(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if (!ehTexto(d.grandeza) || !ehTexto(d.fonteId) || !ID_DE_FONTE.test(d.fonteId) || !ehTexto(d.onde)) return false;
  if ('estrutural' in d && typeof d.estrutural !== 'boolean') return false;
  for (const k of ['unidade', 'condicao', 'limiteDeReferencia']) if (k in d && typeof d[k] !== 'string') return false;
  const temFaixa = 'valorMin' in d || 'valorMax' in d;
  const temValores = 'valores' in d;
  if (temFaixa && temValores) return false;
  if (temFaixa && !(ehNumero(d.valorMin) && ehNumero(d.valorMax) && d.valorMin <= d.valorMax)) return false;
  if (temValores && !(Array.isArray(d.valores) && d.valores.length > 0 && d.valores.every(ehNumero))) return false;
  if ((temFaixa || temValores) && !ehTexto(d.unidade)) return false;
  if (!temFaixa && !temValores && !ehTexto(d.condicao)) return false;
  return true;
}

/**
 * Os dados técnicos do material que estão completos (o resto é ignorado).
 * @param {Material & {dadosTecnicos?: DadoTecnico[]}} material
 * @returns {DadoTecnico[]}
 */
export function dadosTecnicosDe(material) {
  const lista = material?.dadosTecnicos;
  return Array.isArray(lista) ? lista.filter(dadoTecnicoValido) : [];
}

/**
 * Os materiais do catálogo ligados a um insumo das composições que têm dado técnico.
 * @param {string} insumo código do insumo (o código do item da obra)
 * @param {Catalogo} catalogo
 * @returns {{material: Material, dados: DadoTecnico[]}[]}
 */
export function materiaisComDadosTecnicos(insumo, catalogo) {
  if (!ehTexto(insumo)) return [];
  return listaDoCatalogo(catalogo)
    .filter((m) => m && m.insumo === insumo)
    .map((material) => ({ material, dados: dadosTecnicosDe(material) }))
    .filter((x) => x.dados.length > 0);
}

/** Dado de estrutura: marcado assim, ou de material da categoria estrutura. */
export function ehDadoDeEstrutura(dado, material) {
  return dado?.estrutural === true || material?.categoria === 'estrutura';
}

const numeroNaTela = (v) => formatarQuantidade(v, 3);

function unidadeNaTela(unidade) {
  const u = String(unidade).trim();
  if (u === '%') return '%';
  const partes = u.split('/');
  if (partes.length !== 2) return ` ${u}`;
  const [de, por] = partes.map((p) => p.trim());
  return ` ${de} por ${por === 'm' ? 'metro' : por}`;
}

function valorNaTela(d) {
  const u = unidadeNaTela(d.unidade);
  if (Array.isArray(d.valores)) {
    const v = d.valores.map(numeroNaTela);
    // com vírgula decimal, a lista separa por ponto e vírgula ("0,43; 0,5 ou 0,65 mm")
    const separador = v.some((x) => x.includes(',')) ? '; ' : ', ';
    return `${v.length > 1 ? `${v.slice(0, -1).join(separador)} ou ${v[v.length - 1]}` : v[0]}${u}`;
  }
  const unico = d.valorMin === d.valorMax;
  const numeros = unico ? numeroNaTela(d.valorMin) : `${numeroNaTela(d.valorMin)} a ${numeroNaTela(d.valorMax)}`;
  // limite da fonte entra só como referência, nunca como "no mínimo" ou "no máximo"
  if (ehTexto(d.limiteDeReferencia)) return `referência de ${numeros}${u}`;
  return `${unico ? 'cerca de' : 'de'} ${numeros}${u}`;
}

const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// unidade de medida → [unidade de base, quanto vale nela]
const BASE = Object.freeze({
  g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], un: ['un', 1], peca: ['un', 1], pecas: ['un', 1],
});
const naBase = (u) => {
  const n = normalizar(u);
  return BASE[n] || [n, 1];
};

function rendeNaTela(v) {
  if (v >= 10) return formatarQuantidade(Math.round(v), 0);
  return formatarQuantidade(Math.round(v * 10) / 10, 1);
}

/**
 * Quanto uma embalagem do material rende, pelo consumo do dado ("Cada galão de 3,6 L rende de 9 a 18 m² por demão").
 * Só para consumo por m² ou por metro, quando a unidade do consumo bate com o conteúdo da embalagem ou com a
 * unidade de compra. É texto para a tela; nenhuma conta usa.
 * @param {DadoTecnico} dado
 * @param {Material} material
 * @returns {string|null}
 */
export function rendimentoDaEmbalagem(dado, material) {
  if (!dadoTecnicoValido(dado) || ehDadoDeEstrutura(dado, material) || Array.isArray(dado.valores) || !('valorMin' in dado)) return null;
  const m = /^\s*([^/]+?)\s*\/\s*(m²|m)\s*$/.exec(dado.unidade || '');
  if (!m || !material) return null;
  const [, numerador, area] = m;
  const [base, fator] = naBase(numerador);
  let quantidade = null;
  const c = material.conteudo;
  if (c && ehNumero(c.quantidade) && typeof c.unidade === 'string') {
    const [baseDoConteudo, fatorDoConteudo] = naBase(c.unidade);
    if (baseDoConteudo === base) quantidade = (c.quantidade * fatorDoConteudo) / fator;
  }
  if (quantidade === null && typeof material.unidade === 'string' && normalizar(material.unidade) === normalizar(numerador)
    && base !== 'un') quantidade = 1;
  if (quantidade === null) return null;
  const maior = quantidade / dado.valorMin;
  const menor = quantidade / dado.valorMax;
  if (menor < 0.5) return null;
  const a = rendeNaTela(menor);
  const b = rendeNaTela(maior);
  const quanto = a === b ? `cerca de ${a}` : `de ${a} a ${b}`;
  const embalagem = ehTexto(material.embalagem) ? material.embalagem.trim() : material.unidade;
  const porDemao = /dem[aã]o/i.test(dado.grandeza) ? ' por demão' : '';
  return `Cada ${embalagem} rende ${quanto} ${area}${porDemao}.`;
}

/**
 * A frase que a tela mostra para um dado técnico. Dado de estrutura não mostra número.
 * @param {DadoTecnico} dado
 * @param {Material} [material]
 * @returns {{estrutural: true, texto: string, fonteId: string}
 *   | {estrutural: false, texto: string, rende: string|null, fonte: string, fonteId: string}|null}
 */
export function fraseDoDadoTecnico(dado, material) {
  if (!dadoTecnicoValido(dado)) return null;
  if (ehDadoDeEstrutura(dado, material)) {
    return { estrutural: true, texto: EXPLICACAO_DE_ESTRUTURA[dado.grandeza] || EXPLICACAO_PADRAO_DE_ESTRUTURA, fonteId: dado.fonteId };
  }
  const grandeza = maiuscula(dado.grandeza.trim());
  const condicao = ehTexto(dado.condicao) ? dado.condicao.trim() : '';
  const temNumero = 'valorMin' in dado || Array.isArray(dado.valores);
  const texto = temNumero
    ? `${grandeza}: ${valorNaTela(dado)}${condicao ? ` (${condicao})` : ''}.`
    : `${grandeza}: ${condicao}.`;
  return { estrutural: false, texto, rende: rendimentoDaEmbalagem(dado, material), fonte: dado.onde.trim(), fonteId: dado.fonteId };
}
