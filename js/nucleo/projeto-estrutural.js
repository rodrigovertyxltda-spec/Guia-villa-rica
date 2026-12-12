// Leitor do projeto ESTRUTURAL (PDF com texto, texto solto ou DXF). Lê, sem IA, o que está escrito:
// - "Resumo do aço" / "Quadro de ferros" / "Quadro de ferragens": por bitola (mm ou polegada), o peso (kg), o
//   comprimento (m) ou o número de barras de 12 m; os totais CA-50 e CA-60 conferem a soma. Bitola até 6,0 mm é CA-60,
//   de 6,3 para cima é CA-50. Peso que não bate com comprimento × massa por metro vira aviso;
// - volume de concreto (com o fck quando escrito, e por parte: fundação, vigas, pilares, lajes) e área de forma;
// - estacas e brocas (quantidade e comprimento), sapatas (pela lista de números de cada tipo de sapata), laje
//   treliçada, EPS, tela soldada, arame recozido e prego;
// - no DXF, além dos textos, os blocos com nome de estaca e de sapata;
// - parâmetros: tipo de fundação e de laje.
// O que não dá para ler vai para naoLido, com o motivo. Nenhum número é inventado.

import {
  NUM, normal, lerNumeroBr, bitolaDoAco, MASSA_POR_METRO, BARRA_DE_ACO_M, linhasDaEntrada, celulasDaLinha, medicao,
  consolidar, numeroDoRotulo, contarBlocos, formatar,
} from './projeto-ler.js';
import { CHAVES, chavesDoTipo, conferirFaixas } from './projeto-medicoes.js';
import { entidadesDoDxf } from './dxf-ler.js';

const TITULO_DO_ACO = /(RESUMO\s+(DO|DE|DA)\s+(ACO|FERRAGE|ARMA)|QUADRO\s+(DE\s+)?(FERR|ACO|RESUMO)|TABELA\s+(DE|DO)\s+ACO|RESUMO\s+(GERAL\s+)?(DE\s+)?MATERIA.*ACO|QUADRO\s+RESUMO|RESUMO\s+ACO)/;
const RELACAO_DO_ACO = /(RELACAO|LISTA)\s+(DE|DO|DOS)\s+(ACO|FERROS|BARRAS)/;
const CLASSE = /^CA\s*-?\s*(50|60)\s*[AB]?$/;

function nomeDaChave(chave) {
  return CHAVES[chave].nome;
}

function chaveDoAco(bitola) {
  if (bitola <= 6) return `aco-ca60-${bitola === 4.2 ? '4.2' : bitola}`;
  return `aco-ca50-${bitola}`;
}

/** As colunas numéricas da tabela de aço pelo cabeçalho, na ordem (depois da bitola). */
function colunasDoAco(celulas) {
  const cols = [];
  for (const c of celulas) {
    const t = normal(c);
    if (/^(ACO|TIPO|CATEGORIA)$/.test(t)) continue;
    if (/BITOLA|DIAM|^O$|^Ø|^%%C|^\(MM\)$/.test(t)) { if (!cols.includes('bitola')) cols.push('bitola'); continue; }
    if (/PESO|MASSA|\(KG\)|^KG$/.test(t)) cols.push('peso');
    else if (/COMP|C\.\s*TOTAL|C\s*TOTAL|\(M\)$/.test(t)) cols.push('comprimento');
    else if (/BARRA|VARA/.test(t)) cols.push('barras');
    else if (/QUANT|QTD|QTDE|^N\.?O?$/.test(t)) cols.push('quantidade');
    else if (/COLUNA|OBS/.test(t)) cols.push('outra');
  }
  return cols.filter((c) => c !== 'bitola');
}

/** Bitola escrita de um jeito que só bitola tem (Ø, polegada, "6.3", "8.0", "10.0"). */
function bitolaClara(cel) {
  const t = normal(cel);
  if (/Ø|%%C|"|\/|MM|^O\s/.test(t)) return bitolaDoAco(cel);
  if (/^(4[.,]2|5[.,]0|6[.,]0|6[.,]3|8[.,]0|10[.,]0|12[.,]5|16[.,]0|20[.,]0|25[.,]0)$/.test(t)) return bitolaDoAco(cel);
  return null;
}

/**
 * As tabelas de aço do texto: cada região começa no título e vai até 80 células sem bitola ou até outro título.
 * @returns {{porBitola: Map<number, {kg: number, conf: string, trecho: string}>, totais: {50?: number, 60?: number, geral?: number}, avisos: string[], achouTitulo: boolean, achouRelacao: boolean, colunaVazia: boolean}}
 */
function tabelasDeAco(lista) {
  const porBitola = new Map();
  const totais = {};
  const avisos = [];
  let achouTitulo = false;
  let achouRelacao = false;
  let colunaVazia = false;
  for (let i = 0; i < lista.length; i += 1) {
    const t = normal(lista[i]);
    if (RELACAO_DO_ACO.test(t) && !TITULO_DO_ACO.test(t)) achouRelacao = true;
    if (!TITULO_DO_ACO.test(t)) continue;
    achouTitulo = true;
    // As células da região, na ordem.
    const cel = [];
    const deOnde = [];
    let semBitola = 0;
    let k = i;
    const primeira = lista[i].replace(/^.*?(RESUMO|QUADRO|TABELA)[^|]*?(ACO|AÇO|FERRAGENS?|FERROS|RESUMO|ARMADURA)S?\b[^|]*/i, '');
    for (const c of celulasDaLinha(primeira)) { cel.push(c); deOnde.push(i); }
    for (k = i + 1; k < lista.length && semBitola < 80; k += 1) {
      const tk = normal(lista[k]);
      if (TITULO_DO_ACO.test(tk)) break;
      for (const c of celulasDaLinha(lista[k])) {
        cel.push(c);
        deOnde.push(k);
        semBitola = bitolaDoAco(c) ? 0 : semBitola + 1;
      }
    }
    i = k - 1;
    // O cabeçalho: as células antes da primeira bitola.
    const primeiraBitola = cel.findIndex((c) => bitolaClara(c) || (bitolaDoAco(c) && !/^\d+$/.test(c)));
    const cab = primeiraBitola > 0 ? cel.slice(0, primeiraBitola) : [];
    let cols = colunasDoAco(cab);
    if (cols.includes('outra') && cab.some((c) => /COLUNA/i.test(c))) colunaVazia = true;
    let classe = primeiraBitola > 0 ? (normal(cel[primeiraBitola - 1]).match(CLASSE) || [])[1] || null : null;
    let linha = null;
    const somaDaRegiao = { 50: 0, 60: 0 };
    const totaisDaRegiao = {};
    const fechar = () => {
      if (!linha) return;
      const nums = linha.nums;
      const usar = cols.length ? cols : nums.length >= 3 ? ['quantidade', 'comprimento', 'peso'] : nums.length === 2 ? ['comprimento', 'peso'] : [];
      const v = {};
      usar.forEach((c, n) => { if (nums[n] !== undefined && v[c] === undefined) v[c] = nums[n]; });
      const ml = MASSA_POR_METRO[linha.bitola];
      let kg = null;
      let conf = 'alta';
      if (v.peso > 0) {
        kg = v.peso;
        if (v.comprimento > 0) {
          const r = v.peso / (v.comprimento * ml);
          if (r < 0.9 || r > 1.25) {
            conf = 'media';
            avisos.push(`Aço ${formatar(linha.bitola)} mm: o peso escrito (${formatar(v.peso)} kg) não bate com o comprimento (${formatar(v.comprimento)} m). Ficou o peso.`);
          }
        }
      } else if (v.comprimento > 0) {
        kg = v.comprimento * ml;
        conf = 'media';
        avisos.push(`Aço ${formatar(linha.bitola)} mm: peso calculado pelo comprimento (${formatar(v.comprimento)} m × ${formatar(ml)} kg/m).`);
      } else if (v.barras > 0) {
        kg = v.barras * BARRA_DE_ACO_M * ml;
        conf = 'media';
        avisos.push(`Aço ${formatar(linha.bitola)} mm: peso calculado pelas barras de 12 m (${formatar(v.barras)} barras).`);
      } else if (nums.length === 1 && !cols.length) {
        avisos.push(`Aço ${formatar(linha.bitola)} mm: a tabela tem um número só e sem cabeçalho; ficou de fora.`);
      }
      if (cols.includes('peso') && !(v.peso > 0) && (v.barras > 0 || v.comprimento > 0)) colunaVazia = true;
      if (kg > 0) {
        if (linha.classe && ((linha.classe === '60' && linha.bitola > 6) || (linha.classe === '50' && linha.bitola < 6.3))) {
          avisos.push(`Aço ${formatar(linha.bitola)} mm escrito como CA-${linha.classe}: o app contou como CA-${linha.bitola <= 6 ? '60' : '50'}.`);
        }
        somaDaRegiao[linha.bitola <= 6 ? 60 : 50] += kg;
        const atual = porBitola.get(linha.bitola) || { kg: 0, conf: 'alta', trechos: [] };
        atual.kg += kg;
        if (conf === 'media') atual.conf = 'media';
        atual.trechos.push(`${linha.classe ? `CA-${linha.classe} ` : ''}${linha.celulas.join(' ')}`);
        porBitola.set(linha.bitola, atual);
      }
      linha = null;
    };
    for (let n = Math.max(0, primeiraBitola); n < cel.length && primeiraBitola >= 0; n += 1) {
      const c = cel[n];
      const tc = normal(c);
      const cl = tc.match(CLASSE);
      if (cl) { fechar(); classe = cl[1]; continue; }
      if (/TOTAL|PESO\s+TOTAL|SOMA/.test(tc)) {
        fechar();
        // "TOTAL CA50 = 323 kg", "PESO TOTAL (kg)", "CA-50", "323"
        let alvo = (tc.match(/CA\s*-?\s*(50|60)/) || [])[1] || null;
        let valor = (tc.replace(/CA\s*-?\s*(50|60)\s*[AB]?/g, ' ').replace(/\+\s*\d+\s*%/g, ' ').match(new RegExp(`(${NUM})\\s*(KG)?$`)) || [])[1];
        let m = n;
        for (let j = n + 1; j <= Math.min(cel.length - 1, n + 3) && (valor === undefined || !alvo); j += 1) {
          const tj = normal(cel[j]);
          const cj = tj.match(/CA\s*-?\s*(50|60)/);
          if (cj && !alvo) { alvo = cj[1]; m = j; continue; }
          const nj = tj.match(new RegExp(`^(${NUM})\\s*(KG)?$`));
          if (nj && valor === undefined) { valor = nj[1]; m = j; continue; }
          break;
        }
        const v = valor !== undefined ? lerNumeroBr(valor) : null;
        if (v > 0) totaisDaRegiao[alvo || 'geral'] = Math.max(totaisDaRegiao[alvo || 'geral'] || 0, v);
        n = m;
        continue;
      }
      const b = linha && linha.nums.length < Math.max(1, cols.length) ? bitolaClara(c) : bitolaDoAco(c);
      if (b && (!linha || linha.nums.length >= Math.max(1, cols.length) || bitolaClara(c))) {
        fechar();
        linha = { bitola: b, classe, nums: [], celulas: [c] };
        continue;
      }
      if (linha) {
        const num = lerNumeroBr(c);
        if (num !== null && /^[\d.,]+$/.test(c.trim())) { linha.nums.push(num); linha.celulas.push(c); continue; }
        if (/^[A-Z]{2,}/.test(tc)) fechar();
      }
    }
    fechar();
    // O total escrito confere a soma da mesma tabela; tabela só com o total: o total vale.
    for (const [alvo, v] of Object.entries(totaisDaRegiao)) {
      const soma = alvo === 'geral' ? somaDaRegiao[50] + somaDaRegiao[60] : somaDaRegiao[alvo];
      if (soma > 0) {
        if (Math.abs(v - soma) / v > 0.05) avisos.push(`A soma do aço${alvo === 'geral' ? '' : ` CA-${alvo}`} por bitola (${formatar(Math.round(soma))} kg) não bate com o total escrito (${formatar(v)} kg). Ficou a soma por bitola.`);
      } else if (alvo === 'geral' && (totaisDaRegiao['50'] || totaisDaRegiao['60'])) {
        // o total geral junto dos totais por tipo: já contado neles
      } else totais[alvo] = (totais[alvo] || 0) + v;
    }
  }
  return { porBitola, totais, avisos, achouTitulo, achouRelacao, colunaVazia };
}

const PARTES_DO_CONCRETO = [
  [/FUNDA|SAPATA|BLOCO|BALDRAME|ESTACA|RADIER|BROCA/, 'concreto-fundacao'],
  [/VIGA/, 'concreto-vigas'],
  [/PILAR/, 'concreto-pilares'],
  [/LAJE/, 'concreto-lajes'],
];

function fckDe(t) {
  const m = t.match(/F\s*C\s*K\s*[=:]?\s*(\d{2})|\bC\s*-?\s*(20|25|30|35|40)\b|(\d{2})\s*MPA/);
  return m ? Number(m[1] || m[2] || m[3]) : null;
}

/** Volume de concreto e área de forma, por parte e no total. */
function concretoEForma(lista, saida, avisos, naoLido) {
  const vistos = new Set();
  const totais = [];
  const gerais = [];
  const partes = new Map();
  const fcks = new Set();
  let fckSemVolume = null;
  const formas = [];
  const formasTotais = [];
  for (let i = 0; i < lista.length; i += 1) {
    const t = normal(lista[i]);
    if (/CONCRETO|VOLUME/.test(t) && !/FORMA\b/.test(t)) {
      const fck = fckDe(t);
      const r = numeroDoRotulo(lista, i, /M3|M³/);
      if (!r || !(r.valor > 0)) {
        if (fck && /CONCRETO/.test(t)) fckSemVolume = fck;
        continue;
      }
      if (!/CONCRETO|VOLUME/.test(t.slice(0, 60))) continue;
      const chaveDoTrecho = normal(r.trecho);
      if (vistos.has(chaveDoTrecho)) continue;
      vistos.add(chaveDoTrecho);
      if (fck) fcks.add(fck);
      const parte = PARTES_DO_CONCRETO.find(([re]) => re.test(t));
      if (parte && !/TOTAL/.test(t)) {
        const atual = partes.get(parte[1]) || { valor: 0, trecho: r.trecho };
        atual.valor += r.valor;
        partes.set(parte[1], atual);
      } else if (/TOTAL/.test(t)) totais.push(r);
      else gerais.push(r);
    }
    if (/\bFORMAS?\b/.test(t) && !/CONCRETO/.test(t)) {
      const r = numeroDoRotulo(lista, i, /M2|M²/);
      if (r && r.valor > 0 && !vistos.has(`F${normal(r.trecho)}`)) {
        vistos.add(`F${normal(r.trecho)}`);
        (/TOTAL/.test(t) ? formasTotais : formas).push(r);
      }
    }
  }
  for (const [chave, v] of partes) saida.push(medicao(chave, nomeDaChave(chave), v.valor, 'm³', 'tabela', 'alta', v.trecho));
  let total = null;
  if (totais.length) total = totais.sort((a, b) => b.valor - a.valor)[0];
  else if (gerais.length) total = { valor: gerais.reduce((s, r) => s + r.valor, 0), trecho: gerais[0].trecho };
  if (total) {
    let chave = 'concreto';
    if (fcks.size === 1) {
      const f = [...fcks][0];
      if ([20, 25, 30].includes(f)) chave = `concreto-fck${f}`;
      else avisos.push(`Concreto fck ${f} MPa: o app guarda como concreto sem fck.`);
    } else if (fcks.size > 1) avisos.push(`O projeto tem concreto de mais de um fck (${[...fcks].sort().join(', ')} MPa): ficou o volume total.`);
    saida.push(medicao(chave, nomeDaChave(chave), total.valor, 'm³', 'tabela', gerais.length > 1 && !totais.length ? 'media' : 'alta', total.trecho));
    if (gerais.length > 1 && !totais.length) avisos.push('Concreto: o app somou os volumes escritos em mais de um lugar. Confira se não há repetição.');
  } else if (!partes.size) {
    naoLido.push(fckSemVolume ? `O volume de concreto não está escrito (só o fck ${fckSemVolume} MPa).` : 'O volume de concreto não está escrito.');
  }
  const forma = formasTotais.length ? formasTotais.sort((a, b) => b.valor - a.valor)[0] : formas.length ? { valor: formas.reduce((s, r) => s + r.valor, 0), trecho: formas[0].trecho } : null;
  if (forma) saida.push(medicao('forma', nomeDaChave('forma'), forma.valor, 'm²', 'tabela', 'alta', forma.trecho));
  else naoLido.push('A área de forma não está escrita.');
}

/** Estacas, brocas, sapatas e as outras peças escritas. */
function pecas(lista, saida, avisos) {
  const contagem = { estacas: null, brocas: null };
  for (let i = 0; i < lista.length; i += 1) {
    const t = normal(lista[i]);
    for (const [palavra, chave] of [['ESTACA', 'estacas'], ['BROCA', 'brocas']]) {
      if (!t.includes(palavra)) continue;
      const q = t.match(new RegExp(`(?:^|[^\\d.,])(\\d{1,3})\\s*(?:UN\\.?\\s*)?${palavra}S?\\b`))
        || t.match(new RegExp(`${palavra}S?\\b[^0-9]*?(?:QUANTIDADE|QTDE?|TOTAL)?\\s*[=:]\\s*(\\d{1,3})\\b`))
        || t.match(new RegExp(`(?:QUANTIDADE|QTDE?|TOTAL|NUMERO)\\s+(?:DE\\s+)?${palavra}S?\\s*[=:]?\\s*(\\d{1,3})\\b`))
        || t.match(new RegExp(`${palavra}S?\\b.*?\\b(\\d{1,3})\\s*(?:UN|UNID|PC|PCS)\\b`));
      const comp = t.match(new RegExp(`(?:COMPRIMENTO|PROFUNDIDADE|\\bL|\\bH|\\bPROF\\.?)\\s*(?:TOTAL\\s*)?(?:DE\\s+)?(?:${palavra}S?\\s*)?[=:]?\\s*(${NUM})\\s*M\\b`));
      const totalM = t.match(new RegExp(`(?:COMPRIMENTO|METRAGEM)\\s+TOTAL.*?(${NUM})\\s*M\\b`)) || (/TOTAL/.test(t) && t.match(new RegExp(`(${NUM})\\s*M\\b(?!2|3|²|³)`)));
      if (q && Number(q[1]) > 0 && contagem[chave] === null) {
        contagem[chave] = Number(q[1]);
        saida.push(medicao(chave, nomeDaChave(chave), Number(q[1]), 'un', 'texto', 'alta', lista[i]));
        if (comp && !totalM) {
          const L = lerNumeroBr(comp[1]);
          if (L > 0 && L <= 30) {
            saida.push(medicao(`${chave}-m`, nomeDaChave(`${chave}-m`), L * Number(q[1]), 'm', 'texto', 'media', lista[i]));
            avisos.push(`${nomeDaChave(chave)}: comprimento total = ${q[1]} × ${formatar(L)} m.`);
          }
        }
      }
      if (totalM && /COMPRIMENTO|METRAGEM|TOTAL/.test(t)) {
        const L = lerNumeroBr(totalM[1]);
        if (L > 0) saida.push(medicao(`${chave}-m`, nomeDaChave(`${chave}-m`), L, 'm', 'texto', 'alta', lista[i]));
      }
    }
  }
  // Sapatas: "SAPATAS 70X70X70" e, embaixo, os números das sapatas desse tipo ("01,02,03 ... e 30").
  const numeros = new Map();
  let repetidas = 0;
  let achouTipo = false;
  for (let i = 0; i < lista.length; i += 1) {
    const t = normal(lista[i]);
    const tipo = t.match(/\bSAPATAS?\s+(?:TIPO\s+)?(?:S\d+\s+)?(\d{2,3}\s*X\s*\d{2,3}(?:\s*X\s*\d{2,3})?)/);
    const qtd = t.match(/(?:QUANTIDADE|QTDE?|TOTAL)\s+(?:DE\s+)?SAPATAS?\s*[=:]?\s*(\d{1,3})\b|(\d{1,3})\s*SAPATAS\b/);
    if (qtd) {
      saida.push(medicao('sapatas', nomeDaChave('sapatas'), Number(qtd[1] || qtd[2]), 'un', 'texto', 'alta', lista[i]));
      continue;
    }
    if (!tipo) continue;
    achouTipo = true;
    for (let k = i; k <= Math.min(lista.length - 1, i + 4); k += 1) {
      if (k > i && /SAPATA/.test(normal(lista[k]))) break;
      let resto = normal(lista[k]);
      if (k === i) resto = resto.slice(resto.indexOf(tipo[1]) + tipo[1].length);
      const comEstaca = /ESTACAS?\s*(Ø|%%C|O)?\s*\d{2,3}/.test(resto);
      resto = resto.replace(/ESTACAS?\s*(Ø|%%C|O)?\s*\d{2,3}/, ' ').replace(/\bE\b/g, ',').trim();
      if (!/^[\d\s,.;]+$/.test(resto) || !(/,/.test(resto) || comEstaca)) continue;
      for (const n of resto.split(/[\s,.;]+/).filter(Boolean).map(Number)) {
        if (!(n >= 1 && n <= 300)) continue;
        if (numeros.has(n)) repetidas += 1;
        else numeros.set(n, tipo[1]);
      }
    }
  }
  if (numeros.size && !saida.some((m) => m.chave === 'sapatas')) {
    saida.push(medicao('sapatas', nomeDaChave('sapatas'), numeros.size, 'un', 'texto', 'media', `sapatas numeradas de ${Math.min(...numeros.keys())} a ${Math.max(...numeros.keys())}`));
    if (repetidas) avisos.push(`${repetidas === 1 ? 'Um número de sapata aparece' : `${repetidas} números de sapata aparecem`} em mais de um tipo: contado uma vez. Confira no projeto.`);
  } else if (achouTipo && !numeros.size) avisos.push('O projeto tem tipos de sapata, mas o app não achou a lista dos números de cada uma.');

  for (let i = 0; i < lista.length; i += 1) {
    const t = normal(lista[i]);
    if (/LAJE/.test(t) && /TRELI|PRE.?MOLD|PRE.?FABR|VIGOTA/.test(t)) {
      const r = numeroDoRotulo(lista, i, /M2|M²/);
      if (r && r.valor > 0) saida.push(medicao('laje-trelicada', nomeDaChave('laje-trelicada'), r.valor, 'm²', 'texto', 'alta', r.trecho));
    }
    if (/\bEPS\b|ISOPOR|ENCHIMENTO/.test(t)) {
      const r = numeroDoRotulo(lista, i, /M2|M²/);
      if (r && r.valor > 0) saida.push(medicao('eps', nomeDaChave('eps'), r.valor, 'm²', 'texto', 'alta', r.trecho));
    }
    if (/TELA\s+(SOLDADA|ARMADA)|\bQ\s*-?\s*(61|75|92|113|138|159|196)\b/.test(t)) {
      const r = numeroDoRotulo(lista, i, /M2|M²/);
      if (r && r.valor > 0) saida.push(medicao('tela-soldada', nomeDaChave('tela-soldada'), r.valor, 'm²', 'texto', 'alta', r.trecho));
      else {
        const k = numeroDoRotulo(lista, i, /KG/);
        if (k && k.valor > 0) saida.push(medicao('tela-soldada-kg', nomeDaChave('tela-soldada-kg'), k.valor, 'kg', 'texto', 'alta', k.trecho));
      }
    }
  }
  // Arame e prego (embaixo do quadro de ferragens): "ARAME RECOZIDO Nº18 05KG", "PREGO 17X21 02KG".
  let prego = 0;
  let pregoTrecho = '';
  for (const l of lista) {
    const t = normal(l);
    const kg = t.match(new RegExp(`(${NUM})\\s*KGS?\\b(?!.*\\d\\s*KG)`));
    if (!kg) continue;
    const v = lerNumeroBr(kg[1]);
    if (!(v > 0)) continue;
    if (/ARAME\s+(RECOZIDO|N)/.test(t)) saida.push(medicao('arame-recozido', nomeDaChave('arame-recozido'), v, 'kg', 'texto', 'alta', l));
    else if (/^PREGOS?\b/.test(t)) { prego += v; pregoTrecho = pregoTrecho || l; }
  }
  if (prego > 0) saida.push(medicao('prego', nomeDaChave('prego'), prego, 'kg', 'texto', 'alta', pregoTrecho));
}

/** Os parâmetros que o estrutural dá: tipo de fundação e de laje. */
function parametrosDoEstrutural(lista) {
  const t = normal(lista.join(' \n '));
  const saida = [];
  const fundacoes = [['radier', /\bRADIER\b/], ['estaca', /\bESTACAS?\b/], ['broca', /\bBROCAS?\b/], ['sapata', /\bSAPATAS?\b/], ['baldrame', /\bBALDRAMES?\b/]];
  const achadas = fundacoes.filter(([, re]) => re.test(t));
  if (achadas.length) saida.push({ chave: 'fundacao', valor: achadas[0][0], origem: 'texto', confianca: achadas.length > 1 && achadas[0][0] !== 'estaca' ? 'media' : 'alta', trecho: achadas.map(([v]) => v).join(', ') });
  const lajes = [['trelicada', /LAJES?\s+(TRELI|PRE.?MOLDADA\s+TRELI)|TRELICAD/], ['nervurada', /NERVURADA/], ['macica', /LAJES?\s+MACICA/], ['pre-moldada', /LAJES?\s+(PRE.?MOLDADA|PRE.?FABRICADA)|VIGOTAS?\b/]];
  const laje = lajes.find(([, re]) => re.test(t));
  if (laje) saida.push({ chave: 'laje', valor: laje[0], origem: 'texto', confianca: 'alta' });
  return saida;
}

/**
 * Lê o projeto estrutural.
 * @param {{texto?: string|string[], dxf?: string, entidades?: object}} entrada texto do PDF (textoDoPdf), texto solto
 *   e/ou o DXF (o arquivo ou entidadesDoDxf)
 * @returns {{ok: boolean, tipo: 'estrutural', medicoes: object[], parametros: object[], avisos: string[], naoLido: string[]}}
 */
export function lerEstrutural(entrada = {}) {
  const avisos = [];
  const naoLido = [];
  const ent = entrada.entidades || (typeof entrada.dxf === 'string' ? entidadesDoDxf(entrada.dxf) : null);
  if (ent && ent.ok === false) naoLido.push(ent.texto);
  if (ent && ent.ok && ent.unidadeAdivinhada) avisos.push(`O DXF não diz a unidade: o app leu como ${ent.unidade}.`);
  const lista = linhasDaEntrada({ texto: entrada.texto, entidades: ent && ent.ok ? ent : null });
  const brutas = [];
  if (!lista.length && !(ent && ent.ok)) {
    return { ok: false, tipo: 'estrutural', medicoes: [], parametros: [], avisos, naoLido: naoLido.length ? naoLido : ['O arquivo não tem texto para ler (pode ser imagem escaneada). Mande a foto da folha para a leitura com IA.'] };
  }

  const aco = tabelasDeAco(lista);
  avisos.push(...aco.avisos);
  for (const [bitola, v] of [...aco.porBitola].sort((a, b) => a[0] - b[0])) {
    const chave = chaveDoAco(bitola);
    brutas.push(medicao(chave, nomeDaChave(chave), v.kg, 'kg', 'tabela', v.conf, v.trechos[0]));
  }
  for (const classe of ['50', '60']) {
    const total = aco.totais[classe];
    if (total) brutas.push(medicao(`aco-ca${classe}`, nomeDaChave(`aco-ca${classe}`), total, 'kg', 'tabela', 'alta', `total CA-${classe} ${formatar(total)} kg`));
  }
  if (aco.totais.geral) brutas.push(medicao('aco', nomeDaChave('aco'), aco.totais.geral, 'kg', 'tabela', 'media', `peso total ${formatar(aco.totais.geral)} kg`));
  if (aco.colunaVazia) naoLido.push('A coluna de peso do quadro de aço está vazia: o peso saiu das barras ou do comprimento.');
  if (!aco.porBitola.size && !aco.totais['50'] && !aco.totais['60'] && !aco.totais.geral) {
    naoLido.push(aco.achouRelacao ? 'Só a relação de barras por peça, sem o resumo do aço: o app não somou peça por peça.' : aco.achouTitulo ? 'O quadro de aço está no projeto, mas o app não conseguiu ler as linhas.' : 'O projeto não tem resumo do aço escrito.');
  }

  concretoEForma(lista, brutas, avisos, naoLido);
  pecas(lista, brutas, avisos);

  if (ent && ent.ok) {
    const blocos = contarBlocos(ent, [
      { chave: 'estacas', nome: /^(ESTACA|EST\s?\d|STAKE|PILE)/, camada: /ESTACA/ },
      { chave: 'sapatas', nome: /^(SAPATA|SAP\s?\d|FOOTING)/, camada: /SAPATA/ },
      { chave: 'blocos-fundacao', nome: /^(BLOCO\s+(DE\s+)?(FUNDA|COROA)|BC\s?\d)/, camada: /BLOCO.*FUND|COROAMENTO/ },
    ]);
    for (const [chave, v] of blocos) brutas.push(medicao(chave, nomeDaChave(chave), v.quantidade, 'un', 'desenho', 'media', `blocos ${[...v.nomes].join(', ')}`));
  }

  const ordem = chavesDoTipo('estrutural');
  const juntas = consolidar(brutas, avisos, ordem);
  const conferido = conferirFaixas(juntas);
  avisos.push(...conferido.avisos);
  naoLido.push(...conferido.naoLido);
  const parametros = parametrosDoEstrutural(lista);
  return {
    ok: conferido.medicoes.length > 0 || parametros.length > 0,
    tipo: 'estrutural',
    medicoes: conferido.medicoes,
    parametros,
    avisos: [...new Set(avisos)],
    naoLido: [...new Set(naoLido)],
  };
}
