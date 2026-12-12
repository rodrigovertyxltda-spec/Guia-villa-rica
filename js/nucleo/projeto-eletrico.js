// Leitor do projeto ELÉTRICO (PDF com texto, texto solto ou DXF). Lê, sem IA:
// - a lista de materiais (descrição, unidade, quantidade): tomadas, interruptores, luminárias e pontos de luz,
//   quadro, disjuntores (pela corrente), DR, DPS, eletroduto (pelo diâmetro), cabo (pela bitola), caixas 4x2, 4x4 e
//   octogonal;
// - o quadro de cargas: com a tabela numa linha por circuito (texto ou DXF), soma as colunas de iluminação, TUG e
//   TUE, conta os chuveiros e os pontos de ar e os disjuntores de cada circuito; com uma célula por linha (PDF),
//   só os disjuntores, os chuveiros e os pontos de ar;
// - linhas de resumo ("Pontos de luz: 24", "Total de tomadas = 32");
// - no DXF, os blocos (tomada, interruptor, luminária, quadro, chuveiro, ar) e o comprimento das linhas das camadas
//   de eletroduto, com o diâmetro quando a camada diz;
// - parâmetro: ar-condicionado quando o projeto tem ponto de ar.

import {
  NUM, normal, lerNumeroBr, linhasDaEntrada, celulasDaLinha, itensDaLista, medicao, consolidar, contarBlocos, metrosPorCamada,
  formatar,
} from './projeto-ler.js';
import { CHAVES, chavesDoTipo, conferirFaixas } from './projeto-medicoes.js';
import { entidadesDoDxf } from './dxf-ler.js';

const nome = (chave) => CHAVES[chave].nome;
const CORRENTES = [10, 16, 20, 25, 32, 40, 50, 63, 70];
/** Eletroduto em polegada → mm (o diâmetro nominal mais usado no comércio). */
const ELETRODUTO_POL = Object.freeze({ '1/2': 20, '3/4': 25, '1': 32, '1.1/4': 40, '1 1/4': 40 });

function diametroDoEletroduto(t) {
  const mm = t.match(/(?:Ø|DN|DIAM\.?)?\s*(16|20|25|32|40)\s*MM\b/) || t.match(/(?:Ø|DN)\s*(16|20|25|32|40)\b/);
  if (mm) return Number(mm[1]);
  const pol = t.match(/(1[ .]1\/4|1\/2|3\/4|\b1)\s*(?:"|''|POL)/);
  if (pol) return ELETRODUTO_POL[pol[1].replace(' ', '.')] || ELETRODUTO_POL[pol[1]] || null;
  return null;
}

function bitolaDoCabo(t) {
  const m = t.match(/(1[.,]5|2[.,]5|\b4|\b6|\b10|\b16)(?:[.,]0)?\s*MM\s*(?:2|²)/) || t.match(/#\s*(1[.,]5|2[.,]5|4|6|10|16)\b/);
  return m ? m[1].replace(',', '.') : null;
}

function correnteDe(t) {
  const m = t.match(/\b(\d{2})\s*A\b/);
  const a = m ? Number(m[1]) : null;
  return CORRENTES.includes(a) ? a : null;
}

/**
 * A chave de um item da lista de materiais do elétrico. null quando o item não entra na lista do app.
 * @returns {{chave: string, fator?: number, aviso?: string}|null}
 */
export function chaveDoItemEletrico(descricao, unidade) {
  const t = normal(descricao);
  if (unidade === 'm' || unidade === 'barra') {
    const fator = unidade === 'barra' ? 3 : 1;
    const aviso = unidade === 'barra' ? 'contado em barras de 3 m' : undefined;
    if (/ELETRODUTO|CONDUITE|CORRUGADO/.test(t)) {
      const d = diametroDoEletroduto(t);
      return { chave: d ? `eletroduto-${d}` : 'eletroduto', fator, aviso };
    }
    if (unidade === 'm' && /\b(CABO|FIO|CONDUTOR)\b/.test(t) && !/\bPP\b|TELEFON|COAXIAL|REDE|UTP|CAT\s?\d|ANTENA/.test(t)) {
      const b = bitolaDoCabo(t);
      return { chave: b ? `cabo-${b}` : 'cabo' };
    }
    return null;
  }
  if (unidade !== 'un') return null;
  if (/\bDR\b|DIFERENCIAL RESIDUAL|INTERRUPTOR DIFERENCIAL/.test(t)) return { chave: 'dr' };
  if (/\bDPS\b|SURTO/.test(t)) return { chave: 'dps' };
  if (/QUADRO\s+(DE\s+)?(DISTRIBUI|LUZ|CARGA|ENERGIA)|\bQDC\b|\bQDL\b|\bQD\b|CENTRO DE DISTRIBUI/.test(t)) return { chave: 'quadro-distribuicao' };
  if (/DISJUNTOR/.test(t)) {
    const a = correnteDe(t);
    return { chave: a ? `disjuntor-${a}a` : 'disjuntores' };
  }
  if (/CAIXA/.test(t) && /OCTOGONAL|\b4\s*X\s*4\b.*FUNDO MOVEL|TETO/.test(t)) return { chave: 'caixa-octogonal' };
  if (/CAIXA/.test(t) && /\b4\s*X\s*4\b/.test(t)) return { chave: 'caixa-4x4' };
  if (/CAIXA/.test(t) && /\b4\s*X\s*2\b/.test(t)) return { chave: 'caixa-4x2' };
  if (/CHUVEIRO/.test(t) && /PONTO|TOMADA|SAIDA|CIRCUITO/.test(t)) return { chave: 'pontos-chuveiro' };
  if (/AR.?CONDICIONADO|\bSPLIT\b/.test(t) && /PONTO|TOMADA|SAIDA|CIRCUITO/.test(t)) return { chave: 'pontos-ar' };
  if (/INTERRUPTOR|PULSADOR|\bTECLAS?\b.*(SIMPLES|PARALEL)/.test(t) && !/TOMADA/.test(t)) return { chave: 'interruptores' };
  if (/TOMADA/.test(t)) {
    if (/TUE|20\s*A\b.*(CHUV|AR|FORNO)|USO ESPEC|ESPECIFIC/.test(t)) return { chave: 'tomadas-tue' };
    return { chave: 'tomadas-tug' };
  }
  if (/LUMINARIA|PLAFON|PLAFONIER|ARANDELA|SPOT|PONTO DE LUZ|BOCAL|SOQUETE|LAMPADA|PENDENTE/.test(t)) return { chave: 'pontos-luz' };
  return null;
}

const TITULO_DO_QUADRO = /(QUADRO\s+DE\s+(CARGAS?|CIRCUITOS|DISTRIBUICAO)|DIVISAO\s+(DE|DOS)\s+CIRCUITOS|TABELA\s+DE\s+CARGAS|PLANILHA\s+DE\s+CARGAS|RESUMO\s+DE\s+CARGAS)/;

function colunasDoQuadro(celulas) {
  return celulas.map((c) => {
    const t = normal(c);
    if (/^(CIRC|N\.?O?$|NUM|CKT|C\.?$)/.test(t)) return 'circuito';
    if (/ILUM|LUZ|LAMP|LUMIN/.test(t)) return 'luz';
    if (/TUG|TOMADAS?\s*(DE\s+)?USO\s+GERAL|^TOMADAS?$|100\s*VA|600\s*VA/.test(t)) return 'tug';
    if (/TUE|USO\s+ESPEC/.test(t)) return 'tue';
    if (/DISJ|PROTE/.test(t)) return 'disjuntor';
    if (/FIO|CABO|SECAO|BITOLA|CONDUTOR|MM2|MM²/.test(t)) return 'cabo';
    if (/DESCRI|DESTINO|AMBIENTE|LOCAL|CARGA$/.test(t)) return 'descricao';
    if (/POT|^VA$|^W$|TOTAL/.test(t)) return 'potencia';
    if (/TENS|^V$|FASE|CORRENTE|^A$|^I/.test(t)) return 'outra';
    return 'outra';
  });
}

/** O quadro de cargas: as somas por coluna, quando cada circuito é uma linha; senão só os disjuntores e os circuitos. */
function quadroDeCargas(lista, saida, avisos, naoLido) {
  let achou = false;
  const soma = { luz: 0, tug: 0, tue: 0 };
  const tem = { luz: false, tug: false, tue: false };
  const disj = new Map();
  let chuveiros = 0;
  let ares = 0;
  let porLinha = false;
  let trecho = '';
  for (let i = 0; i < lista.length; i += 1) {
    if (!TITULO_DO_QUADRO.test(normal(lista[i]))) continue;
    achou = true;
    trecho = trecho || lista[i];
    // O cabeçalho: a primeira linha com 3 ou mais colunas conhecidas.
    let cols = null;
    let k = i + 1;
    for (; k < Math.min(lista.length, i + 6); k += 1) {
      const c = colunasDoQuadro(celulasDaLinha(lista[k]));
      if (c.filter((x) => x !== 'outra').length >= 3) { cols = c; k += 1; break; }
    }
    if (cols) {
      for (let n = 0; k < lista.length && n < 80; k += 1, n += 1) {
        const cel = celulasDaLinha(lista[k]);
        const t = normal(lista[k]);
        if (TITULO_DO_QUADRO.test(t)) break;
        if (/^(TOTAL|GERAL|SOMA|DEMANDA)/.test(t)) continue;
        if (!/^\d{1,2}[A-Z]?$/.test(normal(cel[0] || '')) || cel.length < 3) {
          if (n > 3 && !/^\d/.test(t)) break;
          continue;
        }
        porLinha = true;
        const valor = (col) => {
          const ix = cols.indexOf(col);
          if (ix < 0 || cel.length !== cols.length) return null;
          return lerNumeroBr(cel[ix]);
        };
        for (const col of ['luz', 'tug', 'tue']) {
          const v = valor(col);
          if (v !== null && v >= 0 && v < 100 && Number.isInteger(v)) { soma[col] += v; tem[col] = true; }
        }
        const a = correnteDe(normal(cel[cols.indexOf('disjuntor')] || '')) || (cel.length !== cols.length ? correnteDe(t) : null);
        if (a) disj.set(a, (disj.get(a) || 0) + 1);
        if (/CHUV/.test(t)) chuveiros += 1;
        if (/AR.?COND|\bSPLIT\b|\bAC\b/.test(t)) ares += 1;
      }
      i = k - 1;
    } else {
      // Uma célula por linha: os disjuntores (um por circuito), os chuveiros e os pontos de ar.
      let pular = 0;
      for (k = i + 1; k < Math.min(lista.length, i + 400); k += 1) {
        const t = normal(lista[k]);
        if (TITULO_DO_QUADRO.test(t) || /LEGENDA|NOTAS?:|LISTA DE MATERIA/.test(t)) break;
        if (/^((DISJ(UNTOR)?\.?|PROTECAO)\s+)?GERAL$|^(IDR|DR|DPS)\b/.test(t)) { pular = 2; continue; }
        if (pular > 0) {
          pular -= 1;
          if (/^\d{2,3}\s*A$/.test(t)) { pular = 0; continue; }
        }
        const m = t.match(/^(?:(?:1|2|3)\s*[PX]\s*)?(\d{2})\s*A$/);
        if (m && CORRENTES.includes(Number(m[1]))) disj.set(Number(m[1]), (disj.get(Number(m[1])) || 0) + 1);
        if (/^CHUV/.test(t)) chuveiros += 1;
        if (/^(AR.?COND|SPLIT)/.test(t)) ares += 1;
      }
      i = k - 1;
    }
  }
  if (!achou) return;
  const conf = porLinha ? 'alta' : 'media';
  for (const col of ['luz', 'tug', 'tue']) {
    if (!tem[col] || !soma[col]) continue;
    const chave = { luz: 'pontos-luz', tug: 'tomadas-tug', tue: 'tomadas-tue' }[col];
    saida.push(medicao(chave, nome(chave), soma[col], 'un', 'tabela', 'alta', trecho));
  }
  for (const [a, q] of [...disj].sort((x, y) => x[0] - y[0])) saida.push(medicao(`disjuntor-${a}a`, nome(`disjuntor-${a}a`), q, 'un', 'tabela', conf, trecho));
  if (chuveiros) saida.push(medicao('pontos-chuveiro', nome('pontos-chuveiro'), chuveiros, 'un', 'tabela', conf, trecho));
  if (ares) saida.push(medicao('pontos-ar', nome('pontos-ar'), ares, 'un', 'tabela', conf, trecho));
  if (!porLinha) {
    naoLido.push('O quadro de cargas veio uma célula por linha: o app leu só os disjuntores, os chuveiros e o ar, sem somar as colunas de luz e de tomadas.');
  } else if (!tem.luz && !tem.tug) {
    naoLido.push('O quadro de cargas não tem as colunas de pontos de luz e de tomadas.');
  }
  if (disj.size) avisos.push('Disjuntores contados um por circuito do quadro de cargas (o geral fica de fora).');
}

const RESUMOS = [
  ['pontos-luz', /(PONTOS?\s+DE\s+(LUZ|ILUMINACAO)|LUMINARIAS)\b/],
  ['tomadas-tug', /\b(TUG|TOMADAS?\s+(DE\s+)?USO\s+GERAL)\b/],
  ['tomadas-tue', /\b(TUE|TOMADAS?\s+(DE\s+)?USO\s+ESPECIFICO)\b/],
  ['interruptores', /\bINTERRUPTORES\b/],
  ['pontos-ar', /PONTOS?\s+DE\s+AR/],
];

/** "Total de pontos de luz: 24", "TUG = 32". Só linhas curtas, com o número depois do rótulo. */
function linhasDeResumo(lista, saida) {
  for (const l of lista) {
    if (l.length > 70) continue;
    const t = normal(l);
    for (const [chave, re] of RESUMOS) {
      const m = t.match(re);
      if (!m) continue;
      const depois = t.slice(m.index + m[0].length).match(new RegExp(`^\\s*(?:\\(UN\\)|TOTAL)?\\s*[=:]\\s*(${NUM})\\s*(?:UN|PCS?|PONTOS?)?\\.?$`));
      const antes = t.match(new RegExp(`^(?:TOTAL\\s+(?:DE\\s+)?)?(?:QUANTIDADE\\s+(?:DE\\s+)?)?(${NUM})\\s+${m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
      const v = lerNumeroBr((depois || antes || [])[1]);
      if (v > 0 && Number.isInteger(v)) saida.push(medicao(chave, nome(chave), v, 'un', 'texto', 'alta', l));
    }
  }
}

const BLOCOS = [
  { chave: 'quadro-distribuicao', nome: /^(QD|QDC|QDL|QUADRO|CD\b|PANEL)/, camada: /QUADRO|\bQD/ },
  { chave: 'pontos-chuveiro', nome: /CHUV|SHOWER/, camada: /CHUV/ },
  { chave: 'pontos-ar', nome: /AR ?COND|SPLIT|\bAC\b/, camada: /AR ?COND|SPLIT/ },
  { chave: 'tomadas-tue', nome: /\bTUE|TOMADA.*(ESPEC|20 ?A)|SOCKET.*20/, camada: /\bTUE/ },
  { chave: 'interruptores', nome: /INTERR|SWITCH|^INT\b|^S\d?\b|PULSADOR|PARALELO|THREE ?WAY/, camada: /INTERR|SWITCH/, nao: /TOMADA/ },
  { chave: 'tomadas-tug', nome: /TOMADA|\bTUG|SOCKET|OUTLET|^TOM\b|^TM\b/, camada: /TOMADA|\bTUG|SOCKET/ },
  { chave: 'pontos-luz', nome: /LUMIN|LAMP|LUZ|LIGHT|PLAFON|ARANDELA|SPOT|PENDENTE|^PL\b/, camada: /LUMIN|ILUM|LIGHT|LUZ/ },
  { chave: 'caixa-octogonal', nome: /OCTOGONAL/, camada: /OCTOGONAL/ },
];

/** O desenho do DXF: os blocos contados e os eletrodutos medidos. */
function desenho(ent, saida, avisos, naoLido) {
  const blocos = contarBlocos(ent, BLOCOS);
  for (const [chave, v] of blocos) saida.push(medicao(chave, nome(chave), v.quantidade, 'un', 'desenho', 'media', `blocos ${[...v.nomes].join(', ')}`));
  const ehEletroduto = (c) => /ELETRODUTO|CONDUITE|CONDUIT|ELETROD|\bTUBUL.*ELE/.test(normal(c).replace(/[_-]+/g, ' '));
  const porCamada = metrosPorCamada(ent, ehEletroduto);
  const porChave = new Map();
  for (const [camada, m] of porCamada) {
    const t = normal(camada).replace(/[_-]+/g, ' ');
    const d = diametroDoEletroduto(t) || (t.match(/\b(16|20|25|32|40)\b/) || [])[1];
    const chave = d ? `eletroduto-${Number(d)}` : 'eletroduto';
    porChave.set(chave, (porChave.get(chave) || 0) + m);
  }
  for (const [chave, m] of porChave) saida.push(medicao(chave, nome(chave), m, 'm', 'desenho', 'media', 'linhas da camada de eletroduto'));
  if (porChave.size) avisos.push('Eletroduto medido pelas linhas do desenho, sem as subidas e descidas nas paredes.');
  if (!blocos.size && !porChave.size) naoLido.push('O desenho do DXF não tem blocos nem camadas com nome de tomada, luz ou eletroduto.');
}

/**
 * Lê o projeto elétrico.
 * @param {{texto?: string|string[], dxf?: string, entidades?: object}} entrada
 * @returns {{ok: boolean, tipo: 'eletrico', medicoes: object[], parametros: object[], avisos: string[], naoLido: string[]}}
 */
export function lerEletrico(entrada = {}) {
  const avisos = [];
  const naoLido = [];
  const ent = entrada.entidades || (typeof entrada.dxf === 'string' ? entidadesDoDxf(entrada.dxf) : null);
  if (ent && ent.ok === false) naoLido.push(ent.texto);
  if (ent && ent.ok && ent.unidadeAdivinhada) avisos.push(`O DXF não diz a unidade: o app leu como ${ent.unidade}.`);
  const lista = linhasDaEntrada({ texto: entrada.texto, entidades: ent && ent.ok ? ent : null });
  if (!lista.length && !(ent && ent.ok)) {
    return { ok: false, tipo: 'eletrico', medicoes: [], parametros: [], avisos, naoLido: naoLido.length ? naoLido : ['O arquivo não tem texto para ler (pode ser imagem escaneada). Mande a foto da folha para a leitura com IA.'] };
  }
  const brutas = [];
  // 1. a lista de materiais
  const daLista = new Map();
  const semLigacao = [];
  for (const item of itensDaLista(lista)) {
    const c = chaveDoItemEletrico(item.descricao, item.unidade);
    if (!c) { semLigacao.push(item.descricao); continue; }
    const q = item.quantidade * (c.fator || 1);
    const atual = daLista.get(c.chave) || { q: 0, trecho: item.trecho, avisos: new Set() };
    atual.q += q;
    if (c.aviso) atual.avisos.add(c.aviso);
    daLista.set(c.chave, atual);
  }
  for (const [chave, v] of daLista) {
    const unidade = CHAVES[chave].unidade;
    brutas.push(medicao(chave, nome(chave), v.q, unidade, 'tabela', v.avisos.size ? 'media' : 'alta', v.trecho));
    for (const a of v.avisos) avisos.push(`${nome(chave)}: ${a}.`);
  }
  // Disjuntor por corrente e o total sem corrente juntos: o total sem corrente só fica se não houver por corrente.
  if (daLista.has('disjuntores') && [...daLista.keys()].some((k) => /^disjuntor-\d+a$/.test(k))) avisos.push('A lista tem disjuntores com e sem a corrente escrita: somados.');
  // 2. o quadro de cargas
  quadroDeCargas(lista, brutas, avisos, naoLido);
  // 3. as linhas de resumo
  linhasDeResumo(lista, brutas);
  // 4. o desenho
  if (ent && ent.ok) desenho(ent, brutas, avisos, naoLido);

  if (!brutas.length) naoLido.push('O app não achou lista de materiais, quadro de cargas nem contagem escrita neste projeto.');
  else if (semLigacao.length) naoLido.push(`${semLigacao.length === 1 ? 'Um item da lista' : `${semLigacao.length} itens da lista`} sem lugar no app (ex.: ${semLigacao.slice(0, 3).join('; ')}).`);
  const juntas = consolidar(brutas, avisos, chavesDoTipo('eletrico'));
  // A lista só com o total de disjuntores e o quadro com a corrente de cada um: fica o do quadro (não soma os dois).
  const porCorrente = juntas.filter((m) => /^disjuntor-\d+a$/.test(m.chave));
  const listaSoTotal = daLista.has('disjuntores') && ![...daLista.keys()].some((k) => /^disjuntor-\d+a$/.test(k));
  let final = juntas;
  if (porCorrente.length && (listaSoTotal || !daLista.has('disjuntores'))) {
    const total = juntas.find((m) => m.chave === 'disjuntores');
    const soma = porCorrente.reduce((x, m) => x + m.quantidade, 0);
    if (total && total.quantidade !== soma) avisos.push(`A lista diz ${formatar(total.quantidade)} disjuntores e o quadro de cargas ${formatar(soma)}: ficou o do quadro, com a corrente de cada um.`);
    final = juntas.filter((m) => m.chave !== 'disjuntores');
  }
  const conferido = conferirFaixas(final);
  avisos.push(...conferido.avisos);
  const parametros = [];
  const ar = conferido.medicoes.find((m) => m.chave === 'pontos-ar');
  if (ar) parametros.push({ chave: 'conforto', valor: 'ar', origem: ar.origem, confianca: ar.confianca === 'alta' ? 'alta' : 'media', trecho: `${formatar(ar.quantidade)} pontos de ar` });
  return {
    ok: conferido.medicoes.length > 0,
    tipo: 'eletrico',
    medicoes: conferido.medicoes,
    parametros,
    avisos: [...new Set(avisos)],
    naoLido: [...new Set([...naoLido, ...conferido.naoLido])],
  };
}
