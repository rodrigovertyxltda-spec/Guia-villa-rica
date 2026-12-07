// Pedido escrito ou falado (seção 6.1: "por toque na lista da obra, por texto ou por voz"): o leitor por regras.
// "preciso de dez sacos de cimento e dois metros cúbicos de areia pra amanhã, urgente" vira duas linhas de pedido,
// com o dia e a marca de urgente. O nome é procurado na lista da obra; o que não bate entra como item fora da lista.
//
// O que não bate com a lista da obra é procurado no catálogo de materiais (dados/materiais.json, js/nucleo/materiais.js,
// casarMaterial): "saquinho de cimento" vira o insumo da lista (com a conta da embalagem) ou, fora da lista, o nome do
// catálogo; a leitura com pouca certeza fica marcada "confira".
//
// O leitor entende fala de verdade: números por extenso ("vinte e cinco", "meio metro", "uma dúzia", "meia dúzia",
// "um milheiro de tijolo"), dias ("pra amanhã", "hoje", "segunda", "dia 12"), "urgente", separadores ("e", vírgula,
// "também", "mais", "e mais") e unidades faladas ("metros cúbicos", "quilos", "latas", "barras"). "Tijolo" é sempre
// material (nunca os Tijolos do app). "Barras de 10" é o item "Barra de 10" (a bitola fica no nome).
//
// Também ficam aqui as regras puras da leitura pela IA (o que vai e o que volta): tirar dado de pessoa do texto antes
// de mandar, conferir campo por campo o que a IA devolveu e casar com a lista da obra. As contas não são da IA.
// Regra pura: não lê relógio, banco nem tela (o dia de hoje vem de quem chama). Roda também no Node.

import { normalizar, itemAtivo } from '../../nucleo/modelo.js';
import { lerQuantidade } from '../../nucleo/dinheiro.js';
import { ehDia, somarDias, diaDaSemana } from '../../nucleo/datas.js';
import { casarMaterial, quantidadeNoInsumo, palavrasDoMaterial } from '../../nucleo/materiais.js';
import { tirarValoresEmReais } from '../../nucleo/ia-validar.js';

/** Maior quantidade que uma linha de pedido aceita (o que passa disso é engano de leitura). */
export const QUANTIDADE_MAXIMA = 100000;
/** Quantas linhas um pedido lido aceita de uma vez. */
export const LINHAS_MAXIMAS = 30;
/** Tamanho máximo do nome de um item. */
export const NOME_MAXIMO = 120;

// ───────────────────────── unidades ─────────────────────────

/** Unidade escrita ou falada (sem acento, minúscula) → unidade guardada. */
const UNIDADES = Object.freeze({
  saco: 'saco', sacos: 'saco', sc: 'saco', saca: 'saco', sacas: 'saco',
  'm³': 'm³', m3: 'm³', metro3: 'm³',
  'm²': 'm²', m2: 'm²', metro2: 'm²',
  m: 'm', metro: 'm', metros: 'm', ml: 'm', mt: 'm', mts: 'm',
  kg: 'kg', quilo: 'kg', quilos: 'kg', kilo: 'kg', kilos: 'kg', quilograma: 'kg', quilogramas: 'kg',
  t: 't', tonelada: 't', toneladas: 't',
  un: 'un', und: 'un', unid: 'un', unidade: 'un', unidades: 'un', peca: 'un', pecas: 'un', pc: 'un', pcs: 'un',
  barra: 'barra', barras: 'barra', vara: 'barra', varas: 'barra',
  lata: 'lata', latas: 'lata',
  galao: 'galão', galoes: 'galão',
  balde: 'balde', baldes: 'balde',
  rolo: 'rolo', rolos: 'rolo',
  caixa: 'caixa', caixas: 'caixa',
  pacote: 'pacote', pacotes: 'pacote',
  milheiro: 'milheiro', milheiros: 'milheiro',
  l: 'l', litro: 'l', litros: 'l', lt: 'l', lts: 'l',
  tubo: 'tubo', tubos: 'tubo',
  dia: 'dia', dias: 'dia',
  caminhao: 'caminhão', caminhoes: 'caminhão',
});

// Unidades de mais de uma palavra (a mais longa primeiro).
const FRASES_DE_UNIDADE = Object.freeze([
  [['metros', 'cubicos'], 'm³'], [['metro', 'cubico'], 'm³'], [['metros', 'cubico'], 'm³'], [['metro', 'cubicos'], 'm³'],
  [['metros', 'quadrados'], 'm²'], [['metro', 'quadrado'], 'm²'], [['metros', 'quadrado'], 'm²'], [['metro', 'quadrados'], 'm²'],
  [['metros', 'lineares'], 'm'], [['metro', 'linear'], 'm'],
]);

// Unidade que muitas vezes é o começo do nome do item ("caixa d'água", "tubo de PVC", "rolo de lona").
const UNIDADE_QUE_E_NOME = new Set(['barra', 'lata', 'galão', 'balde', 'rolo', 'caixa', 'pacote', 'tubo']);

// Troca de unidade que vira conta: a falada → a da lista.
const CONVERSOES = Object.freeze({ 'milheiro>un': 1000, 't>kg': 1000, 'kg>t': 0.001 });

/** Unidades para escolher na tela (lista de valores aceitos, também para a resposta da IA). */
export const UNIDADES_DA_TELA = Object.freeze(['un', 'saco', 'm³', 'm²', 'm', 'kg', 't', 'l', 'barra', 'lata', 'galão', 'balde', 'rolo', 'caixa', 'pacote', 'milheiro', 'tubo', 'dia', 'caminhão']);

/**
 * Unidade escrita de qualquer jeito → a unidade guardada ('Metros cúbicos' → 'm³', 'L' → 'l'). '' quando não conhece.
 * @param {unknown} texto
 * @returns {string}
 */
export function unidadeConhecida(texto) {
  if (typeof texto !== 'string') return '';
  const t = normalizar(texto).replace(/[.:]$/, '').replace(/\s+/g, ' ');
  if (!t) return '';
  if (Object.hasOwn(UNIDADES, t)) return UNIDADES[t];
  for (const [palavras, unidade] of FRASES_DE_UNIDADE) if (palavras.join(' ') === t) return unidade;
  const semAcento = t.replace('³', '3').replace('²', '2');
  if (Object.hasOwn(UNIDADES, semAcento)) return UNIDADES[semAcento];
  return UNIDADES_DA_TELA.includes(t) ? t : '';
}

// Unidade para comparar (a da lista pode estar escrita de outro jeito: 'L', 'sc', 'm3').
function canonica(unidade) {
  return unidadeConhecida(String(unidade ?? '')) || normalizar(unidade);
}

// ───────────────────────── texto em pedaços ─────────────────────────

const MARCAS = /[̀-ͯ]/g;

// Cópia do texto do mesmo tamanho, sem acento e em minúsculas: os índices valem nos dois.
function espelho(texto) {
  let saida = '';
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    const code = c.charCodeAt(0);
    if (code >= 0xd800 && code <= 0xdfff) {
      saida += c;
      continue;
    }
    if (c === '³' || c === '²') {
      saida += c;
      continue;
    }
    const simples = c.normalize('NFD').replace(MARCAS, '').toLowerCase();
    saida += simples.length === 1 ? simples : (simples[0] || ' ');
  }
  return saida;
}

// Ponto só separa no fim da frase (seguido de espaço ou no fim): "top.algo" e "3.5" ficam inteiros.
const PEDACOS = /\d+(?:[.,]\d+)*|[a-z³²]+(?:-[a-z]+)*|[^\S\n]+|\n+|(?:[,;!?]|\.(?=\s|$))+|[^a-z\d\s]/g;

function emPedacos(original) {
  const norm = espelho(original);
  const lista = [];
  for (const m of norm.matchAll(PEDACOS)) {
    const t = m[0];
    let tipo = 'outro';
    if (/^\d/.test(t)) tipo = 'num';
    else if (/^[a-z³²]/.test(t)) tipo = 'pal';
    else if (/^\n/.test(t) || /^[,;!?]/.test(t) || (t[0] === '.' && (m.index + t.length >= norm.length || /\s/.test(norm[m.index + t.length])))) tipo = 'sep';
    else if (/^\s/.test(t)) tipo = 'esp';
    lista.push({ ini: m.index, fim: m.index + t.length, norm: t, tipo, valor: null, fora: false });
  }
  // "m3" e "m2" escritos juntos são unidade.
  for (let i = 0; i + 1 < lista.length; i += 1) {
    const a = lista[i];
    const b = lista[i + 1];
    if (a.tipo === 'pal' && a.norm === 'm' && b.tipo === 'num' && (b.norm === '3' || b.norm === '2') && a.fim === b.ini) {
      lista.splice(i, 2, { ...a, fim: b.fim, norm: b.norm === '3' ? 'm³' : 'm²' });
    }
  }
  // "3d" e "2d" escritos juntos são palavra ("maquete 3d", "planta 3d"), não "3 unidades" (conferência da junção A1,
  // 07/12/2026: antes, "3 un de Maquete").
  for (let i = 0; i + 1 < lista.length; i += 1) {
    const a = lista[i];
    const b = lista[i + 1];
    if (a.tipo === 'num' && (a.norm === '3' || a.norm === '2') && b.tipo === 'pal' && b.norm === 'd' && a.fim === b.ini) {
      lista.splice(i, 2, { ...a, fim: b.fim, norm: `${a.norm}d`, tipo: 'pal' });
    }
  }
  for (const p of lista) if (p.tipo === 'num') p.valor = lerQuantidade(p.norm);
  return lista;
}

// ───────────────────────── números por extenso ─────────────────────────

const VALOR = Object.freeze({
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16,
  dezessete: 17, dezassete: 17, dezoito: 18, dezenove: 19, dezanove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cincoenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700,
  oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
});

// Ordem de grandeza: 3 centena, 2 dezena (10 a 90), 1 unidade (0 a 9).
function classe(palavra) {
  if (palavra === 'mil') return 'mil';
  if (!Object.hasOwn(VALOR, palavra)) return null;
  const v = VALOR[palavra];
  if (v >= 100) return 3;
  if (v >= 10) return 2;
  return 1;
}

function proximo(pedacos, i) {
  let j = i;
  while (j < pedacos.length && (pedacos[j].tipo === 'esp' || pedacos[j].fora)) j += 1;
  return j < pedacos.length ? j : -1;
}

const MEIO = new Set(['meio', 'meia']);
const DUZIA = new Set(['duzia', 'duzias']);

// Lê um número a partir do pedaço i (por extenso, ou algarismos seguidos de "mil" ou "dúzia").
// Devolve { valor, fim } (fim: índice do último pedaço usado), ou null.
function lerNumero(pedacos, i) {
  const primeiro = pedacos[i];
  let valor = 0;
  let milhares = 0;
  let ultimo = null;
  let fim = -1;
  let j = i;
  if (primeiro.tipo === 'num') {
    if (primeiro.valor === null) return null;
    valor = primeiro.valor;
    fim = i;
    ultimo = 'algarismo';
    j = i + 1;
    const k = proximo(pedacos, j);
    if (k >= 0 && pedacos[k].norm === 'mil') {
      milhares = valor * 1000;
      valor = 0;
      fim = k;
      ultimo = 'mil';
      j = k + 1;
    }
  } else if (primeiro.tipo === 'pal' && MEIO.has(primeiro.norm)) {
    valor = 0.5;
    fim = i;
    ultimo = 'meio';
    j = i + 1;
  } else if (!(primeiro.tipo === 'pal' && classe(primeiro.norm))) {
    return null;
  }
  while (ultimo !== 'meio' && ultimo !== 'algarismo') {
    const k = proximo(pedacos, j);
    if (k < 0) break;
    const p = pedacos[k];
    if (p.tipo !== 'pal') break;
    if (p.norm === 'e' && fim >= 0) {
      const n = proximo(pedacos, k + 1);
      const seguinte = n >= 0 && pedacos[n].tipo === 'pal' ? pedacos[n].norm : '';
      const c = classe(seguinte);
      if (MEIO.has(seguinte)) {
        valor += 0.5;
        fim = n;
        break;
      }
      if (c && c !== 'mil' && (ultimo === 'mil' || c < ultimo)) {
        j = n;
        continue;
      }
      break;
    }
    const c = classe(p.norm);
    if (!c) break;
    if (c === 'mil') {
      milhares += (valor || 1) * 1000;
      valor = 0;
      ultimo = 'mil';
      fim = k;
      j = k + 1;
      continue;
    }
    // "um cento de tijolos": cento sem "e" depois é cem (vezes o que veio antes).
    if (p.norm === 'cento') {
      const n = proximo(pedacos, k + 1);
      if (!(n >= 0 && pedacos[n].norm === 'e')) {
        valor = (valor || 1) * 100;
        fim = k;
        break;
      }
    }
    if (ultimo !== null && ultimo !== 'mil' && c >= ultimo) break;
    valor += VALOR[p.norm];
    ultimo = c;
    fim = k;
    j = k + 1;
  }
  if (fim < 0) return null;
  let total = milhares + valor;
  // Dúzia: "uma dúzia" = 12; "meia dúzia" = 6; "duas dúzias e meia" = 30.
  const d = proximo(pedacos, fim + 1);
  let duzia = false;
  if (d >= 0 && pedacos[d].tipo === 'pal' && DUZIA.has(pedacos[d].norm)) {
    duzia = true;
    total *= 12;
    fim = d;
    const e = proximo(pedacos, d + 1);
    const m = e >= 0 ? proximo(pedacos, e + 1) : -1;
    if (e >= 0 && pedacos[e].norm === 'e' && m >= 0 && MEIO.has(pedacos[m].norm)) {
      total += 6;
      fim = m;
    }
  }
  return { valor: total, fim, duzia };
}

// Junta cada número (por extenso ou em algarismos) num pedaço só, com o valor.
function juntarNumeros(pedacos) {
  const saida = [];
  for (let i = 0; i < pedacos.length; i += 1) {
    const p = pedacos[i];
    const daPalavra = p.tipo === 'pal' && (classe(p.norm) || MEIO.has(p.norm));
    const doAlgarismo = p.tipo === 'num' && p.valor !== null;
    if (!daPalavra && !doAlgarismo) {
      saida.push(p);
      continue;
    }
    // "meio" sozinho só é número antes de unidade ou de nome ("meio metro", "meia lata"); "meia dúzia" também.
    const lido = lerNumero(pedacos, i);
    if (!lido) {
      saida.push(p);
      continue;
    }
    const soMeio = lido.fim === i && MEIO.has(p.norm);
    saida.push({ ini: p.ini, fim: pedacos[lido.fim].fim, norm: soMeio ? p.norm : String(lido.valor), tipo: 'num', valor: lido.valor, fora: false, porExtenso: daPalavra, meio: soMeio, duzia: lido.duzia });
    i = lido.fim;
  }
  return saida;
}

// ───────────────────────── dia e urgência ─────────────────────────

const DIAS_DA_SEMANA = Object.freeze({ domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 });
const MESES = Object.freeze({
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
});
const ANTES_DO_DIA = new Set(['para', 'pra', 'pro', 'ate', 'na', 'no', 'o', 'a', 'de', 'em', 'lá', 'la']);
const URGENCIA = new Set(['urgente', 'urgencia', 'urgentemente']);
const DIA_ANTES_DA_DATA = new Set(['para', 'pra', 'pro', 'ate', 'dia', 'no', 'em', 'entrega', 'entregar', 'chegar', 'ja']);

function doisDigitos(n) {
  return String(n).padStart(2, '0');
}

function diaDoMes(hoje, dia, mes) {
  const ano = Number(hoje.slice(0, 4));
  const mesDeHoje = Number(hoje.slice(5, 7));
  if (mes) {
    for (const a of [ano, ano + 1]) {
      const d = `${a}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
      if (ehDia(d) && d >= hoje) return d;
    }
    return null;
  }
  for (let k = 0; k < 3; k += 1) {
    const m = ((mesDeHoje - 1 + k) % 12) + 1;
    const a = ano + Math.floor((mesDeHoje - 1 + k) / 12);
    const d = `${a}-${doisDigitos(m)}-${doisDigitos(dia)}`;
    if (ehDia(d) && d >= hoje) return d;
  }
  return null;
}

// Marca como "fora" os pedaços de dia e de urgência e devolve o que eles dizem.
function lerQuando(pedacos, hoje) {
  let urgente = false;
  let explicito = null; // dia escrito (dd/mm ou "dia 12"): vale mais que tudo
  let semana = null;
  let relativo = null;
  const valido = ehDia(hoje);
  const tirar = (de, ate) => {
    // Leva junto a preposição que vem logo antes ("para amanhã", "até sexta", "é urgente").
    let ini = de;
    let k = de - 1;
    while (k >= 0 && pedacos[k].tipo === 'esp') k -= 1;
    while (k >= 0 && pedacos[k].tipo === 'pal' && (ANTES_DO_DIA.has(pedacos[k].norm) || pedacos[k].norm === 'e')) {
      ini = k;
      k -= 1;
      while (k >= 0 && pedacos[k].tipo === 'esp') k -= 1;
    }
    for (let x = ini; x <= ate; x += 1) pedacos[x].fora = true;
  };
  for (let i = 0; i < pedacos.length; i += 1) {
    const p = pedacos[i];
    if (p.fora) continue;
    if (p.tipo === 'pal') {
      const n = proximo(pedacos, i + 1);
      const seguinte = n >= 0 ? pedacos[n] : null;
      if (URGENCIA.has(p.norm)) {
        urgente = true;
        tirar(i, i);
      } else if (p.norm === 'com' && seguinte && URGENCIA.has(seguinte.norm)) {
        urgente = true;
        tirar(i, n);
      } else if (p.norm === 'hoje') {
        urgente = true;
        let fim = i;
        if (seguinte && seguinte.tipo === 'pal' && seguinte.norm === 'mesmo') fim = n;
        tirar(i, fim);
      } else if (p.norm === 'agora' || ((p.norm === 'pra' || p.norm === 'para') && seguinte && seguinte.norm === 'ja')) {
        urgente = true;
        tirar(i, p.norm === 'agora' ? i : n);
      } else if (p.norm === 'depois' && seguinte && seguinte.norm === 'de') {
        const a = proximo(pedacos, n + 1);
        if (a >= 0 && pedacos[a].norm === 'amanha') {
          relativo = 2;
          tirar(i, a);
        }
      } else if (p.norm === 'amanha') {
        if (relativo === null) relativo = 1;
        let fim = i;
        if (seguinte && seguinte.tipo === 'pal' && seguinte.norm === 'cedo') fim = n;
        tirar(i, fim);
      } else if (Object.hasOwn(DIAS_DA_SEMANA, p.norm.replace(/-feira$/, ''))) {
        semana = DIAS_DA_SEMANA[p.norm.replace(/-feira$/, '')];
        let fim = i;
        if (seguinte && seguinte.tipo === 'pal' && seguinte.norm === 'feira') fim = n;
        tirar(i, fim);
      } else if (p.norm === 'dia' && seguinte && ((seguinte.tipo === 'num' && Number.isInteger(seguinte.valor) && seguinte.valor >= 1 && seguinte.valor <= 31) || seguinte.norm === 'primeiro')) {
        // "dia 12", "dia 12 de janeiro", "dia primeiro" (o dia 1).
        const numeroDoDia = seguinte.norm === 'primeiro' ? 1 : seguinte.valor;
        let fim = n;
        let mes = null;
        const de = proximo(pedacos, n + 1);
        const nomeDoMes = de >= 0 && pedacos[de].norm === 'de' ? proximo(pedacos, de + 1) : -1;
        if (nomeDoMes >= 0 && Object.hasOwn(MESES, pedacos[nomeDoMes].norm)) {
          mes = MESES[pedacos[nomeDoMes].norm];
          fim = nomeDoMes;
        }
        if (valido) explicito = diaDoMes(hoje, numeroDoDia, mes) || explicito;
        tirar(i, fim);
      } else if (p.norm === 'primeiro' && seguinte && seguinte.norm === 'de') {
        // "primeiro de janeiro": o dia 1 do mês.
        const nomeDoMes = proximo(pedacos, n + 1);
        if (nomeDoMes >= 0 && Object.hasOwn(MESES, pedacos[nomeDoMes].norm)) {
          if (valido) explicito = diaDoMes(hoje, 1, MESES[pedacos[nomeDoMes].norm]) || explicito;
          tirar(i, nomeDoMes);
        }
      }
    } else if (p.tipo === 'num' && Number.isInteger(p.valor)) {
      // dd/mm ou dd/mm/aaaa
      const barra = pedacos[i + 1];
      const mes = pedacos[i + 2];
      // "3/8" depois de "de" é bitola, não dia: o dia vem no começo ou depois de "para", "dia", "até", "no", "em".
      let a = i - 1;
      while (a >= 0 && (pedacos[a].tipo === 'esp' || pedacos[a].fora)) a -= 1;
      const antes = a >= 0 ? pedacos[a] : null;
      const lugarDeDia = !antes || antes.tipo === 'sep' || (antes.tipo === 'pal' && DIA_ANTES_DA_DATA.has(antes.norm));
      if (lugarDeDia && barra && barra.norm === '/' && mes && mes.tipo === 'num' && Number.isInteger(mes.valor) && mes.valor >= 1 && mes.valor <= 12 && p.valor >= 1 && p.valor <= 31) {
        let fim = i + 2;
        let ano = null;
        if (pedacos[i + 3] && pedacos[i + 3].norm === '/' && pedacos[i + 4] && pedacos[i + 4].tipo === 'num') {
          const a = pedacos[i + 4].norm;
          if (/^\d{2}$|^\d{4}$/.test(a)) {
            ano = a.length === 2 ? `20${a}` : a;
            fim = i + 4;
          }
        }
        if (valido) {
          if (ano) {
            const d = `${ano}-${doisDigitos(mes.valor)}-${doisDigitos(p.valor)}`;
            if (ehDia(d)) explicito = d;
          } else {
            explicito = diaDoMes(hoje, p.valor, mes.valor) || explicito;
          }
        }
        tirar(i, fim);
      }
    }
  }
  let paraQuando = null;
  if (valido) {
    if (explicito) paraQuando = explicito;
    else if (semana !== null) {
      const ate = (semana - diaDaSemana(hoje) + 7) % 7;
      paraQuando = somarDias(hoje, ate === 0 ? 7 : ate);
    } else if (relativo !== null) paraQuando = somarDias(hoje, relativo);
    else if (urgente) paraQuando = hoje;
  }
  return { urgente, paraQuando };
}

// ───────────────────────── enfeites e separadores ─────────────────────────

// Palavras que não são item (pedido de cortesia, "preciso de", cumprimento). Comparadas sem acento.
const ENFEITES = Object.freeze([
  ['por', 'favor'], ['vou', 'precisar', 'de'], ['vamos', 'precisar', 'de'], ['vai', 'precisar', 'de'],
  ['preciso', 'de'], ['precisamos', 'de'], ['precisa', 'de'], ['preciso'], ['precisamos'], ['precisa'],
  ['a', 'gente'], ['eu', 'quero'], ['quero'], ['queria'], ['manda'], ['mande'], ['mandar'], ['me', 've'], ['me', 'manda'],
  ['traz'], ['traga'], ['trazer'], ['ta', 'faltando'], ['esta', 'faltando'], ['faltando'], ['faltou'], ['falta'],
  ['acabou'], ['compra'], ['comprar'], ['pede'], ['pedir'], ['pedido', 'de'], ['ai'], ['ok'], ['beleza'], ['oi'], ['ola'],
  ['bom', 'dia'], ['boa', 'tarde'], ['boa', 'noite'], ['obrigado'], ['obrigada'], ['valeu'], ['pfv'], ['pf'], ['ne'],
  ['entao'], ['tipo'], ['uns'], ['umas'], ['mais', 'ou', 'menos'], ['aproximadamente'], ['cerca', 'de'],
]);

function tirarEnfeites(pedacos) {
  for (let i = 0; i < pedacos.length; i += 1) {
    const p = pedacos[i];
    if (p.fora || p.tipo !== 'pal') continue;
    for (const frase of ENFEITES) {
      if (frase[0] !== p.norm) continue;
      const usados = [i];
      let k = i;
      let bate = true;
      for (let w = 1; w < frase.length; w += 1) {
        k = proximo(pedacos, k + 1);
        if (k < 0 || pedacos[k].norm !== frase[w]) {
          bate = false;
          break;
        }
        usados.push(k);
      }
      if (bate) {
        for (const u of usados) pedacos[u].fora = true;
        break;
      }
    }
  }
}

const LIGACOES = new Set(['e', 'tambem', 'mais']);
const DE = new Set(['de', 'do', 'da', 'dos', 'das', 'd']);
// Palavra antes de um número que faz dele parte do nome ("barra de 10", "cano de 100", "tubo nº 40").
const ANTES_DE_NUMERO_DO_NOME = new Set([...DE, 'com', 'x', 'por', 'n', 'no', 'numero', 'bitola', 'tamanho', 'cp', 'tipo']);

function significativos(pedacos) {
  return pedacos.filter((p) => !p.fora && p.tipo !== 'esp');
}

// Unidade que começa no pedaço i (de uma lista só de significativos): { unidade, fim } ou null.
function unidadeEm(lista, i) {
  for (const [palavras, unidade] of FRASES_DE_UNIDADE) {
    if (palavras.every((w, k) => lista[i + k] && lista[i + k].norm === w)) return { unidade, fim: i + palavras.length - 1, palavra: palavras[0] };
  }
  const p = lista[i];
  if (p && p.tipo === 'pal' && Object.hasOwn(UNIDADES, p.norm)) return { unidade: UNIDADES[p.norm], fim: i, palavra: p.norm };
  return null;
}

// Material que se pede pela medida: o número logo depois dele (sem unidade em seguida) é a medida, não a quantidade
// ("fio dois e meio", "fio 2,5", "cano 100", "ferro 3/8", "disjuntor 20").
const PALAVRAS_DE_MEDIDA = new Set(['fio', 'cabo', 'cano', 'tubo', 'ferro', 'vergalhao', 'disjuntor', 'registro']);

// O número da posição i é parte do nome (a medida do material), e não a quantidade?
// - logo depois de "de", "x", "nº", "bitola"... ("barras de 10", "cano de cem", "tubo nº 40");
// - depois da barra de uma fração ("3/8": o 8) ou antes de "x" com outro número ("caixa 4x2": o 4);
// - logo depois de um material pedido pela medida, sem unidade em seguida ("fio 2,5").
function numeroDoNome(parte, i) {
  const antes = parte[i - 1];
  const depois = parte[i + 1];
  if (depois && depois.tipo === 'pal' && depois.norm === 'x' && parte[i + 2] && parte[i + 2].tipo === 'num') return true;
  if (!antes) return false;
  // "piso de 30 m²", "areia de 2 m³": área e volume depois do "de" são a quantidade, não a medida do material
  // (conferência da junção A1, 07/12/2026: a folha dizia "falta a quantidade" com a quantidade escrita).
  const u = unidadeEm(parte, i + 1);
  if (u && (u.unidade === 'm²' || u.unidade === 'm³') && antes.tipo === 'pal' && DE.has(antes.norm)) return false;
  if (antes.tipo === 'pal' && ANTES_DE_NUMERO_DO_NOME.has(antes.norm)) return true;
  if (antes.tipo === 'outro' && antes.norm === '/') return true;
  if (antes.tipo === 'pal' && PALAVRAS_DE_MEDIDA.has(antes.norm) && !unidadeEm(parte, i + 1)) return true;
  return false;
}

// Índice do número que é a quantidade numa parte: o primeiro que não é parte do nome (numeroDoNome). Sem nenhum
// assim, -1: "cano de cem" não tem quantidade (o 100 é a medida do cano). O "meio" sozinho também vale
// ("meio metro de areia"), fora do estrito.
function indiceDaQuantidade(parte, estrito = false) {
  for (let i = 0; i < parte.length; i += 1) {
    const p = parte[i];
    if (p.tipo !== 'num' || p.valor === null || p.meio) continue;
    if (!numeroDoNome(parte, i)) return i;
  }
  if (estrito) return -1;
  // "meio metro de areia": o meio sozinho é a quantidade (o "e meio" depois de outra coisa não é).
  return parte.findIndex((p, i) => p.tipo === 'num' && p.meio && !(i > 0 && parte[i - 1].norm === 'e'));
}

// Separa em partes: vírgula, ponto, quebra de linha, e "e", "também", "mais" antes de um número.

function emPartes(pedacos) {
  const lista = significativos(pedacos);
  const partes = [];
  let atual = [];
  const fechar = () => {
    if (atual.length) partes.push(atual);
    atual = [];
  };
  for (let i = 0; i < lista.length; i += 1) {
    const p = lista[i];
    if (p.tipo === 'sep') {
      fechar();
      continue;
    }
    // "dois metros e meio de areia": o "e meio" continua a quantidade (não começa outro item).
    if (p.tipo === 'pal' && p.norm === 'e' && lista[i + 1] && lista[i + 1].meio && !unidadeEm(lista, i + 2)) {
      atual.push(p, lista[i + 1]);
      i += 1;
      continue;
    }
    if (p.tipo === 'pal' && LIGACOES.has(p.norm)) {
      let k = i;
      while (k < lista.length && lista[k].tipo === 'pal' && (LIGACOES.has(lista[k].norm) || DE.has(lista[k].norm))) k += 1;
      if (k < lista.length && lista[k].tipo === 'num') {
        fechar();
        i = k - 1;
        continue;
      }
      if (k >= lista.length || lista[k].tipo === 'sep') {
        // "e" ou "também" no fim de uma parte: só ligação.
        i = k - 1;
        continue;
      }
    }
    // Fala sem vírgula: um número depois do nome, seguido de unidade, começa outro item
    // ("dez sacos de cimento dois metros de areia"). Número de nome ("cabo de 2,5 mm") não conta como quantidade.
    const q = indiceDaQuantidade(atual, true);
    if (p.tipo === 'num' && q >= 0) {
      const antes = atual[atual.length - 1];
      if (antes && antes.tipo === 'pal' && !ANTES_DE_NUMERO_DO_NOME.has(antes.norm) && unidadeEm(lista, i + 1)) {
        // Nome antes do número ("cimento dez sacos areia dois metros"): o que vem depois da unidade é do próximo.
        let sobra = [];
        if (atual[0].tipo === 'pal' && q > 0) {
          const u = unidadeEm(atual, q + 1);
          const corte = u ? u.fim + 1 : q + 1;
          if (corte < atual.length) {
            sobra = atual.slice(corte);
            atual = atual.slice(0, corte);
          }
        }
        fechar();
        atual = sobra;
      }
    }
    atual.push(p);
  }
  fechar();
  return partes;
}

// ───────────────────────── casar com a lista da obra ─────────────────────────

const PALAVRAS_VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'para', 'pra', 'com', 'um', 'uma', 'o', 'a', 'os', 'as', 'no', 'na', 'em', 'd']);

// Como a obra chama o material: o nome falado acha o item da lista mesmo com outra palavra.
// "Tijolo" é o bloco cerâmico de vedação (material, nunca os Tijolos do app).
// A primeira palavra precisa estar no item; as outras só desempatam ("tijolo" não é o "Piso cerâmico").
const SINONIMOS = Object.freeze({
  tijolo: ['bloco', 'ceramico'],
  ferro: ['aco'],
  vergalhao: ['aco'],
  pedra: ['brita'],
  cano: ['tubo'],
  fio: ['cabo'],
  azulejo: ['revestimento', 'ceramico'],
  cal: ['cal'],
});

function palavrasDe(texto) {
  return normalizar(texto).split(/[^a-z0-9³²]+/).filter((t) => t && !PALAVRAS_VAZIAS.has(t));
}

function singular(t) {
  if (t.length > 4 && t.endsWith('oes')) return `${t.slice(0, -3)}ao`;
  if (t.length > 4 && t.endsWith('aes')) return `${t.slice(0, -3)}ao`;
  // "disjuntores" → disjuntor, "luzes" → luz (a mesma regra dos dois lados: do pedido e da lista).
  if ((t.length > 5 && t.endsWith('res')) || (t.length > 4 && t.endsWith('zes'))) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith('s')) return t.slice(0, -1);
  return t;
}

/**
 * Item da lista que mais combina com o nome escrito ou falado. Precisa bater pelo menos metade das palavras.
 * Material vale mais que mão de obra ("tijolo" é sempre o material).
 * @returns {object|null}
 */
export function acharItemPeloNome(nome, itens) {
  const procura = palavrasDe(nome).filter((t) => t.length >= 3 || /^\d+$/.test(t)).map(singular).filter((t) => t.length >= 3);
  if (!procura.length) return null;
  let melhor = null;
  let melhorNota = 0;
  let bateram = 0;
  for (const item of itens || []) {
    if (!itemAtivo(item)) continue;
    const doItem = new Set(palavrasDe(`${item.descricao || ''} ${item.codigo || ''}`).map(singular));
    let nota = 0;
    let extra = 0;
    for (const t of procura) {
      if (doItem.has(t)) {
        nota += 1;
        // A palavra dita está no nome do item: vale mais que o sinônimo ("azulejo" é o revestimento que diz azulejo,
        // e não o piso cerâmico).
        extra += 0.3;
        continue;
      }
      const outros = SINONIMOS[t];
      if (outros && doItem.has(outros[0])) {
        nota += 1;
        extra += outros.filter((s) => doItem.has(s)).length * 0.1;
      }
    }
    if (nota === 0) continue;
    const comeca = normalizar(item.descricao || '').startsWith(procura[0]) ? 0.5 : 0;
    const material = item.categoria === 'mao-de-obra' ? 0 : 0.25;
    const total = nota + comeca + material + extra;
    // Empate: a descrição mais curta e, com a mesma descrição (o mesmo material em outra etapa), a maior quantidade.
    const curta = String(item.descricao || '').length - String((melhor && melhor.descricao) || '').length;
    const maior = (Number(item.quantidade) || 0) > (Number(melhor && melhor.quantidade) || 0);
    if (total > melhorNota || (total === melhorNota && melhor && (curta < 0 || (curta === 0 && maior)))) {
      melhor = item;
      melhorNota = total;
      bateram = nota;
    }
  }
  if (!melhor) return null;
  return bateram * 2 >= procura.length ? melhor : null;
}

function arredondarQuantidade(q) {
  if (q === null || q === undefined) return null;
  return Math.round(q * 1000) / 1000;
}

function maiuscula(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Unidades de medida (peso, comprimento, área, volume): trocar a peça comprada (barra, rolo) por elas perde a medida
// da peça (a bitola do ferro, o diâmetro do cano, a seção do fio).
const UNIDADES_DE_MEDIDA = new Set(['kg', 't', 'm', 'm²', 'm³', 'l']);

// A unidade dita é a da embalagem do material? "tubo" e "vara" de cano ou de ferro são a barra.
function mesmaEmbalagem(falada, unidadeDoMaterial) {
  const a = canonica(falada);
  const b = canonica(unidadeDoMaterial);
  return a === b || (b === 'barra' && a === 'tubo');
}

// O peso da embalagem dito no nome ("cimento de 25 kg", "25 kg de cimento", "cimento CP II de 25 kg"), em qualquer
// lugar: { kg, resto } (o nome sem o peso) ou null.
const PESO_NO_NOME = /(?:^|\s)(?:de\s+)?(\d+(?:[.,]\d+)?)\s*(?:kg|quilos?|kilos?)(?=\s|$)(?:\s+(?:de|do|da)(?=\s|$))?/i;
function pesoDito(nome) {
  const m = PESO_NO_NOME.exec(nome);
  if (!m) return null;
  const kg = lerQuantidade(m[1]);
  if (!(kg > 0)) return null;
  const resto = `${nome.slice(0, m.index)} ${nome.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim()
    .replace(/^(?:de|do|da)\s+|\s+(?:de|do|da)$/i, '');
  if (!/\p{L}/u.test(resto)) return null;
  return { kg, resto };
}

// O peso da embalagem escrito na descrição do item da lista ("Cimento (saco de 50 kg)" → 50), ou null.
function pesoDaDescricao(descricao) {
  const m = /(\d+(?:[.,]\d+)?)\s*kg\b/i.exec(String(descricao || ''));
  const kg = m ? lerQuantidade(m[1]) : null;
  return kg > 0 ? kg : null;
}

// Quantos materiais do catálogo levam ao mesmo insumo (ferro: 6,3 mm, 8 mm, 10 mm...). Mais de um: a medida importa.
const POR_INSUMO = new WeakMap();
function insumoTemVariasMedidas(material, catalogo) {
  if (!material || !material.insumo) return false;
  const lista = Array.isArray(catalogo) ? catalogo : (catalogo && Array.isArray(catalogo.materiais) ? catalogo.materiais : []);
  let contagem = catalogo && typeof catalogo === 'object' ? POR_INSUMO.get(catalogo) : null;
  if (!contagem) {
    contagem = new Map();
    for (const m of lista) if (m && typeof m.insumo === 'string') contagem.set(m.insumo, (contagem.get(m.insumo) || 0) + 1);
    if (catalogo && typeof catalogo === 'object') POR_INSUMO.set(catalogo, contagem);
  }
  return (contagem.get(material.insumo) || 0) > 1;
}

// O nome do catálogo diz uma medida que a pessoa não disse ("Lâmpada LED 9 W" para "lâmpadas", "Tubo de PVC para
// esgoto 100 mm" para "tubo de esgoto")? A linha fica marcada "confira".
function medidaNaoDita(material, nomeDito) {
  const doMaterial = palavrasDoMaterial(String(material.nome || '')).palavras.filter((p) => /\d/.test(p));
  if (!doMaterial.length) return false;
  const ditas = palavrasDoMaterial(String(nomeDito || '')).palavras.filter((p) => /\d/.test(p));
  return !doMaterial.some((p) => ditas.includes(p));
}

function marcaDoCatalogoDe(doCatalogo, nomeDito, comNomeDoCatalogo) {
  if (!doCatalogo) return {};
  const confira = doCatalogo.confianca < CONFIANCA_SEM_CONFERIR || (comNomeDoCatalogo && medidaNaoDita(doCatalogo.material, nomeDito));
  return { material: doCatalogo.material.id, ...(confira ? { confira: true } : {}) };
}

/**
 * Uma linha do pedido organizado a partir do nome, da quantidade e da unidade dita (ou lida pela IA): casa com a lista
 * da obra e acerta a unidade. Unidade dita que a lista usa de outro jeito vira conta quando dá (milheiro → un);
 * "metro" de areia ou de piso é o m³ ou o m² da lista; o que não dá para trocar fica com a unidade dita e a marca
 * `unidadeDaLista` (a tela mostra "a lista usa …").
 * Com o catálogo de materiais:
 * - sem unidade dita, o número conta a embalagem ("4 saquinhos de cimento"), menos no milheiro, em que conta a peça
 *   ("cem telhas" são 100 telhas, nunca 100 milheiros);
 * - o peso dito ("de 25 kg", em qualquer lugar do nome) acerta a conta com o saco da lista;
 * - peça comprada que a lista conta em medida (12 barras de ferro 3/8 e a lista em kg) fica na unidade de compra,
 *   com o nome do catálogo: a bitola não some;
 * - o catálogo com certeza alta (CONFIANCA_SEM_CONFERIR) vale mais que o nome parecido da lista ("2 cano de cem" é o
 *   tubo de esgoto de 100 mm, não o tubo de água).
 * Quantidade null (a pessoa disse só a medida: "cano de cem") fica null: a tela pede a quantidade.
 * @param {{nome: string, quantidade: number|null, unidade?: string, palavraDaUnidade?: string}} o
 * @param {object[]} itens itens da obra
 * @returns {{item: string|null, codigo: string, descricao: string, unidade: string, quantidade: number|null,
 *   foraDaLista: boolean, unidadeDaLista?: string}}
 */
export function montarLinha(o, itens, catalogo = null) {
  const nomeDito = String(o.nome || '').replace(/\s+/g, ' ').trim().slice(0, NOME_MAXIMO);
  const peso = pesoDito(nomeDito);
  const nome = peso ? peso.resto : nomeDito;
  let quantidade = o.quantidade === null || o.quantidade === undefined || o.quantidade === '' ? null : Number(o.quantidade);
  if (quantidade !== null && !Number.isFinite(quantidade)) quantidade = null;
  let falada = o.unidade ? (unidadeConhecida(o.unidade) || String(o.unidade).slice(0, 12)) : '';
  const palavra = o.palavraDaUnidade || falada;
  // Unidade que muitas vezes é o começo do nome ("caixa d'água", "tubo de esgoto"): só é o nome quando o item da
  // lista começa com ela e o que vem depois de "de" também é desse item. "Uma caixa de parafuso" é a caixa (unidade)
  // de parafuso, nunca a caixa d'água.
  let item = null;
  let unidadeEraNome = false;
  if (falada && UNIDADE_QUE_E_NOME.has(falada)) {
    const comUnidade = acharItemPeloNome(`${palavra} ${nome}`, itens);
    const comecaComUnidade = comUnidade && normalizar(comUnidade.descricao || '').startsWith(singular(normalizar(palavra)).slice(0, 4));
    if (comecaComUnidade && acharItemPeloNome(nome, [comUnidade])) {
      item = comUnidade;
      unidadeEraNome = true;
    } else {
      item = acharItemPeloNome(nome, itens);
    }
  } else {
    item = acharItemPeloNome(nome, itens);
  }
  // O catálogo de materiais diz o que é: quando o nome não bateu com a lista, qual insumo da lista (pelo código);
  // quando bateu, a embalagem ("saquinho de 25 kg" do item "cimento" em saco de 50 kg vira meio saco).
  let doCatalogo = null;
  if (catalogo) {
    const nomeDoCatalogo = peso ? `${peso.resto} de ${formatarPeso(peso.kg)} kg` : (unidadeEraNome ? `${palavra} de ${nome}` : nome);
    doCatalogo = pelaCatalogo(nomeDoCatalogo, itens, catalogo);
    if (!item && !unidadeEraNome && !peso && falada && UNIDADE_QUE_E_NOME.has(falada)) {
      // Fora da lista, a unidade também pode ser o começo do nome no catálogo ("duas caixas d'água", "caixa de luz"):
      // vale quando o catálogo tem mais certeza com ela e o material começa com ela. Aí o número conta as peças.
      const comUnidade = pelaCatalogo(`${palavra} de ${nome}`, itens, catalogo);
      if (comUnidade && (!doCatalogo || comUnidade.confianca > doCatalogo.confianca)
        && normalizar(comUnidade.material.nome || '').startsWith(singular(normalizar(palavra)).slice(0, 4))) {
        doCatalogo = comUnidade;
        falada = '';
      }
    }
    if (item && doCatalogo && doCatalogo.item && doCatalogo.item.id !== item.id && doCatalogo.confianca >= CONFIANCA_SEM_CONFERIR) {
      item = doCatalogo.item; // o catálogo tem certeza e aponta outro insumo da lista: vale o catálogo
      unidadeEraNome = false;
    }
    // A lista já disse o item e o catálogo não muda a conta (outro insumo com pouca certeza, ou a mesma embalagem da
    // lista): fica como antes, sem a marca do catálogo.
    if (item && doCatalogo && !(doCatalogo.item && doCatalogo.item.id === item.id
      && Number(doCatalogo.material.fator) > 0 && doCatalogo.material.fator !== 1)) doCatalogo = null;
    if (doCatalogo && !doCatalogo.item && peso && doCatalogo.material.conteudo && doCatalogo.material.conteudo.unidade === 'kg'
      && doCatalogo.material.conteudo.quantidade !== peso.kg) {
      doCatalogo = null; // o peso dito não é o da embalagem do catálogo: fica o nome dito
    }
    if (!item && doCatalogo && doCatalogo.item) item = doCatalogo.item;
  }
  let pesoFeito = false;
  if (peso && item && quantidade !== null) {
    // "4 sacos de 25 kg de cimento" e a lista em saco de 50 kg: 2 sacos da lista.
    const daLista = canonica(item.unidade);
    const doItem = pesoDaDescricao(item.descricao) || (doCatalogo && doCatalogo.material.conteudo && doCatalogo.material.conteudo.unidade === 'kg'
      && !(Number(doCatalogo.material.fator) > 0 && doCatalogo.material.fator !== 1) ? doCatalogo.material.conteudo.quantidade : null);
    if (doItem && daLista !== 'kg' && (!falada || canonica(falada) === daLista)) {
      quantidade = quantidade * peso.kg / doItem;
      pesoFeito = true;
    }
  }
  if (doCatalogo && doCatalogo.item && !pesoFeito) {
    const m = doCatalogo.material;
    const fator = Number(m.fator) > 0 ? Number(m.fator) : 1;
    // Sem unidade dita, conta-se a embalagem ("12 vergalhões", "4 saquinhos"); no milheiro, a peça ("cem telhas").
    const naEmbalagem = falada ? mesmaEmbalagem(falada, m.unidade) : canonica(m.unidade) !== 'milheiro';
    if (naEmbalagem && fator !== 1) {
      const daLista = canonica(item.unidade);
      if (daLista !== canonica(m.unidade) && UNIDADES_DE_MEDIDA.has(daLista) && insumoTemVariasMedidas(m, catalogo)) {
        // A peça comprada (barra, rolo) e a lista em medida (kg, m): a linha fica na unidade de compra, com o nome do
        // catálogo, para a loja saber a bitola. A dica mostra o item da lista.
        return {
          item: null, codigo: '', descricao: m.nome, unidade: falada || m.unidade, quantidade: arredondarQuantidade(quantidade), foraDaLista: true,
          parecido: item.descricao || '', unidadeDaLista: String(item.unidade || '').trim(), ...marcaDoCatalogoDe(doCatalogo, nomeDito, true),
        };
      }
      const convertida = quantidade !== null ? quantidadeNoInsumo(m, quantidade) : null;
      if (convertida) quantidade = convertida.quantidade;
      falada = String(item.unidade || '').trim() || falada;
    }
  }
  if (!item) {
    if (doCatalogo) {
      const m = doCatalogo.material;
      // Sem unidade dita e o catálogo em milheiro: são peças ("cem telhas").
      const unidade = falada || (canonica(m.unidade) === 'milheiro' && m.conteudo && m.conteudo.unidade === 'un' ? 'un' : (m.unidade || 'un'));
      return {
        item: null, codigo: '', descricao: m.nome, unidade, quantidade: arredondarQuantidade(quantidade), foraDaLista: true,
        ...marcaDoCatalogoDe(doCatalogo, nomeDito, true),
      };
    }
    const descricao = unidadeEraNome ? `${singular(normalizar(palavra))} de ${nome}` : nomeDito;
    return {
      item: null, codigo: '', descricao: maiuscula(descricao), unidade: falada || 'un', quantidade: arredondarQuantidade(quantidade), foraDaLista: true,
    };
  }
  const marcaDoCatalogo = marcaDoCatalogoDe(doCatalogo, nomeDito, false);
  const daLista = String(item.unidade || '').trim();
  let unidade = daLista || falada || 'un';
  let diferente = null;
  // A unidade que era o nome ("duas caixas d'água") vale como a peça da lista; contada em medida (o tubo de esgoto em
  // m), a quantidade dita não vira metro: fica na unidade dita, com a dica do item.
  const unidadeDaPeca = unidadeEraNome && !(UNIDADES_DE_MEDIDA.has(canonica(daLista)) && !UNIDADES_DE_MEDIDA.has(canonica(falada)));
  if (falada && daLista && !unidadeDaPeca && !pesoFeito) {
    const a = canonica(falada);
    const b = canonica(daLista);
    if (a !== b) {
      const fator = CONVERSOES[`${a}>${b}`];
      if (fator) {
        if (quantidade !== null) quantidade *= fator;
      } else if (a === 'm' && (b === 'm³' || b === 'm²')) { /* "dois metros de areia": o m³ da lista */ }
      else {
        unidade = falada;
        diferente = daLista;
      }
    }
  }
  if (diferente) {
    // Unidade que não dá para trocar ("3 latas de tinta" e a lista em L): fica fora da lista, com o nome dito e a
    // dica do item parecido. Se a pessoa trocar a unidade para a da lista, a tela liga de novo ao item.
    const descricao = unidadeEraNome ? `${singular(normalizar(palavra))} de ${nome}` : nomeDito;
    return {
      item: null, codigo: '', descricao: maiuscula(descricao), unidade, quantidade: arredondarQuantidade(quantidade), foraDaLista: true,
      parecido: item.descricao || '', unidadeDaLista: diferente, ...marcaDoCatalogo,
    };
  }
  return {
    item: item.id, codigo: item.codigo || '', descricao: item.descricao || maiuscula(nomeDito), unidade, quantidade: arredondarQuantidade(quantidade), foraDaLista: false,
    ...marcaDoCatalogo,
  };
}

function formatarPeso(kg) {
  return String(kg).replace('.', ',');
}

/** Abaixo desta certeza, a linha que veio do catálogo fica marcada "confira". */
export const CONFIANCA_SEM_CONFERIR = 0.85;

/**
 * O material do catálogo que o nome quis dizer e, quando ele é o insumo de um item da lista da obra (o código do item é
 * o insumo do material), esse item. null quando o catálogo não acha nada com certeza mínima (CONFIANCA_MINIMA).
 * @returns {{material: object, confianca: number, item: object|null}|null}
 */
function pelaCatalogo(nome, itens, catalogo) {
  let achado;
  try {
    achado = casarMaterial(nome, catalogo);
  } catch {
    return null;
  }
  if (!achado || !achado.material) return null;
  const m = achado.material;
  const insumo = typeof m.insumo === 'string' ? m.insumo : '';
  const item = insumo ? (itens || []).find((i) => itemAtivo(i) && i.categoria !== 'mao-de-obra' && i.codigo === insumo) || null : null;
  return { material: m, confianca: achado.confianca, item };
}

/**
 * A pessoa mudou o nome ou a unidade de uma linha do pedido organizado: liga de novo à lista da obra (ou desliga).
 * Linha da lista com outra unidade sai da lista (com a dica do item parecido); linha fora da lista cujo nome bate
 * com um item, na mesma unidade (ou sem unidade), passa a ser o item da lista. Não faz conta de troca de unidade:
 * o que a pessoa escreveu fica.
 * @param {{item?: string|null, codigo?: string, descricao?: string, unidade?: string, quantidade?: number|null}} linha
 * @param {object[]} itens itens da obra
 * @returns {object} a linha nova (as outras marcas, como lidoPelaIA, ficam)
 */
export function religarLinha(linha, itens) {
  const { parecido: _p, unidadeDaLista: _u, ...resto } = linha || {};
  const unidade = String(resto.unidade || '').trim();
  const doItem = resto.item ? (itens || []).find((i) => i.id === resto.item && itemAtivo(i)) : null;
  if (doItem) {
    const daLista = String(doItem.unidade || '').trim();
    if (!unidade || !daLista || canonica(unidade) === canonica(daLista)) {
      return { ...resto, codigo: doItem.codigo || '', descricao: doItem.descricao || resto.descricao || '', unidade: daLista || unidade, foraDaLista: false };
    }
    return { ...resto, item: null, codigo: '', foraDaLista: true, parecido: doItem.descricao || '', unidadeDaLista: daLista };
  }
  const nome = String(resto.descricao || '').trim();
  const item = nome ? acharItemPeloNome(nome, itens) : null;
  if (!item) return { ...resto, item: null, codigo: '', foraDaLista: true };
  const daLista = String(item.unidade || '').trim();
  if (!unidade || !daLista || canonica(unidade) === canonica(daLista)) {
    return { ...resto, item: item.id, codigo: item.codigo || '', descricao: item.descricao || nome, unidade: daLista || unidade, foraDaLista: false };
  }
  return { ...resto, item: null, codigo: '', foraDaLista: true, parecido: item.descricao || '', unidadeDaLista: daLista };
}

// ───────────────────────── o leitor ─────────────────────────

function textoDe(original, lista) {
  if (!lista.length) return '';
  return original.slice(lista[0].ini, lista[lista.length - 1].fim).replace(/\s+/g, ' ').trim();
}

const SOLTOS = new Set([':', '-', '–', '—', '•', '*', '+', '"', '“', '”', '=']);

// O nome sem ligação nem artigo nas pontas.
function aparar(lista) {
  let a = 0;
  let b = lista.length;
  // Só o enfeite de pontuação sai das pontas; o resto do que a pessoa escreveu fica como veio.
  const solta = (p) => p.tipo === 'outro' && SOLTOS.has(p.norm);
  const ponta = (p) => (p.tipo === 'pal' && (PALAVRAS_VAZIAS.has(p.norm) || LIGACOES.has(p.norm))) || solta(p);
  while (a < b && ponta(lista[a])) a += 1;
  while (b > a && ponta(lista[b - 1])) b -= 1;
  return lista.slice(a, b);
}

// A linha passou do teto depois da conta da embalagem? (O teto vale para o que vai para a loja, não só para o dito.)
function grandeDemais(linha) {
  return linha && typeof linha.quantidade === 'number' && linha.quantidade > QUANTIDADE_MAXIMA;
}

const BITOLA = /^[\d\s.,/x"']*(?:mm|pol|polegadas?)?$/i;

function lerParte(original, parte, itens, catalogo, anterior = null) {
  // "metro e meio de tubo": unidade sem número, com "e meio".
  const u0 = unidadeEm(parte, 0);
  if (u0 && parte[u0.fim + 1] && parte[u0.fim + 1].norm === 'e' && parte[u0.fim + 2] && parte[u0.fim + 2].meio) {
    let k = u0.fim + 3;
    while (k < parte.length && DE.has(parte[k].norm)) k += 1;
    const nome = textoDe(original, aparar(parte.slice(k)));
    if (nome) return { linha: montarLinha({ nome, quantidade: 1.5, unidade: u0.unidade, palavraDaUnidade: u0.palavra }, itens, catalogo), unidadeDita: u0 };
  }
  const n = indiceDaQuantidade(parte);
  if (n < 0) {
    // Só a medida do material, sem quantidade ("cano de cem", "fio dois e meio", "barras de 10"): a linha entra sem
    // quantidade (a tela pede) e o número fica no nome. Nunca vira 100 barras nem 2,5 rolos.
    const temMedida = parte.some((p) => p.tipo === 'num' && p.valor !== null && !p.meio);
    const todo = aparar(parte);
    if (temMedida && todo.length && /\p{L}/u.test(textoDe(original, todo))) {
      if (u0 && u0.fim === 0) {
        let k = 1;
        while (k < parte.length && DE.has(parte[k].norm)) k += 1;
        const resto = textoDe(original, aparar(parte.slice(k)));
        if (resto && BITOLA.test(resto) && /\d/.test(resto)) {
          const nome = `${maiuscula(normalizar(singular(u0.palavra)))} de ${resto}`;
          return { linha: { item: null, codigo: '', descricao: nome.slice(0, NOME_MAXIMO), unidade: u0.unidade, quantidade: null, foraDaLista: true, bitola: true } };
        }
      }
      return { linha: montarLinha({ nome: textoDe(original, todo), quantidade: null }, itens, catalogo) };
    }
    return { naoEntendi: textoDe(original, parte) };
  }
  let quantidade = parte[n].valor;
  let k = n + 1;
  // "dois e meio metros"
  if (parte[k] && parte[k].norm === 'e' && parte[k + 1] && parte[k + 1].meio && Number.isInteger(quantidade)) {
    quantidade += 0.5;
    k += 2;
  }
  let unidade = '';
  let palavraDaUnidade = '';
  let unidadeDita = null;
  const u = unidadeEm(parte, k);
  if (u) {
    unidade = u.unidade;
    palavraDaUnidade = u.palavra;
    unidadeDita = u;
    k = u.fim + 1;
    // "dois metros e meio de areia"
    if (parte[k] && parte[k].norm === 'e' && parte[k + 1] && parte[k + 1].meio && Number.isInteger(quantidade)) {
      quantidade += 0.5;
      k += 2;
    }
  } else if (anterior && !parte[n].duzia && parte[k] && DE.has(parte[k].norm)) {
    // "três sacos de cimento e dois de areia": o "dois de areia" é em sacos (a unidade dita antes), não a da lista.
    unidade = anterior.unidade;
    palavraDaUnidade = anterior.palavra;
    unidadeDita = anterior;
  }
  while (k < parte.length && DE.has(parte[k].norm)) k += 1;
  let nomeLista = aparar(parte.slice(k));
  // O nome antes do número ("cimento, dez sacos"; "areia dois metros").
  if (!nomeLista.length) nomeLista = aparar(parte.slice(0, n));
  if (!(quantidade > 0) || quantidade > QUANTIDADE_MAXIMA) return { naoEntendi: textoDe(original, parte) };
  let nome = textoDe(original, nomeLista);
  // "barras de 10", "barra de 3/8": o que sobrou é a bitola; o item é "Barra de 10".
  if (unidade && nome && BITOLA.test(nome) && /\d/.test(nome)) {
    nome = `${maiuscula(normalizar(palavraDaUnidade ? singular(palavraDaUnidade) : unidade))} de ${nome}`;
    return { linha: { item: null, codigo: '', descricao: nome.slice(0, NOME_MAXIMO), unidade, quantidade: arredondarQuantidade(quantidade), foraDaLista: true, bitola: true }, unidadeDita };
  }
  if (!nome || !/[\p{L}]/u.test(nome)) return { naoEntendi: textoDe(original, parte) };
  const linha = montarLinha({ nome, quantidade, unidade, palavraDaUnidade }, itens, catalogo);
  if (grandeDemais(linha)) return { naoEntendi: textoDe(original, parte) };
  return { linha, unidadeDita };
}

/**
 * Lê um pedido escrito ou falado.
 * @param {string} texto
 * @param {object[]} itens itens da obra
 * @param {string} hoje 'AAAA-MM-DD'
 * @returns {{linhas: Array<{item: string|null, codigo: string, descricao: string, unidade: string, quantidade: number,
 *   foraDaLista: boolean, unidadeDaLista?: string}>, urgente: boolean, paraQuando: string|null, naoEntendi: string[]}}
 *   urgente: "urgente", "hoje", "para hoje", "agora"; paraQuando: o dia dito (ou hoje, no urgente sem dia);
 *   naoEntendi: pedaços sem número ou sem nome (a pessoa corrige)
 */
export function lerPedidoEscrito(texto, itens, hoje, catalogo = null) {
  const original = String(texto ?? '').normalize('NFC').slice(0, 1000);
  const pedacos = juntarNumeros(emPedacos(original));
  const quando = lerQuando(pedacos, hoje);
  tirarEnfeites(pedacos);
  const linhas = [];
  const naoEntendi = [];
  let anterior = null;
  for (const parte of emPartes(pedacos)) {
    const r = lerParte(original, parte, itens, catalogo, anterior);
    anterior = r.unidadeDita || null;
    if (r.linha && linhas.length < LINHAS_MAXIMAS) linhas.push(r.linha);
    else if (r.naoEntendi && /[\p{L}\d]/u.test(r.naoEntendi)) naoEntendi.push(r.naoEntendi.slice(0, 120));
  }
  return { linhas, urgente: quando.urgente, paraQuando: quando.paraQuando, naoEntendi };
}

// ───────────────────────── leitura pela IA: o que vai e o que volta ─────────────────────────

const REMOVIDO = '[removido]';

// Palavras de nome de pessoa que não são tiradas: ligam nomes ("da", "dos") ou são palavras do pedido.
const PALAVRAS_QUE_FICAM = new Set(['da', 'das', 'de', 'do', 'dos', 'e', 'exemplo', 'filho', 'junior', 'neto', 'sobrinho']);

/**
 * As palavras dos nomes das pessoas (equipe e quem está na obra) que não vão para a IA: sem acento, minúsculas,
 * com 2 letras ou mais e fora de PALAVRAS_QUE_FICAM. "João Exemplo" tira "joao" (o "exemplo" fica).
 * @param {unknown} pessoas lista de nomes
 * @returns {Set<string>}
 */
export function palavrasDasPessoas(pessoas) {
  const saida = new Set();
  for (const nome of Array.isArray(pessoas) ? pessoas.slice(0, 500) : []) {
    if (typeof nome !== 'string') continue;
    for (const palavra of normalizar(nome).match(/[\p{L}\p{N}]+/gu) || []) {
      if (palavra.length >= 2 && !PALAVRAS_QUE_FICAM.has(palavra) && !/^\d+$/.test(palavra)) saida.add(palavra);
    }
  }
  return saida;
}

/**
 * Tira do texto o que nunca vai para a IA: e-mail, CPF, CNPJ, telefone, chave Pix e o nome de quem é da equipe ou
 * da obra (cada palavra do nome, sem olhar acento nem maiúscula) viram "[removido]".
 * Quantidade, medida e data continuam ("10 sacos", "2,5 m", "12/12").
 * @param {unknown} texto
 * @param {unknown} [pessoas] nomes das pessoas da obra (equipe e membros)
 * @returns {string}
 */
export function limparParaIA(texto, pessoas = []) {
  const nomes = palavrasDasPessoas(pessoas);
  const limpo = tirarValoresEmReais(String(texto ?? '').slice(0, 2000))
    // e-mail
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, REMOVIDO)
    // chave aleatória do Pix (formato de UUID)
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, REMOVIDO)
    // "pix: qualquer-coisa", "chave pix 123…"
    .replace(/\b(pix)\b(\s*(?:chave)?\s*[:=-]?\s*)[^\s,;]+/giu, `$1$2${REMOVIDO}`)
    // CPF, CNPJ e telefone: 8 algarismos ou mais, com ou sem espaço, ponto, traço, parênteses e o +55
    .replace(/\+?\(?\d(?:[\s.()-]*\d){7,}\)?/g, (trecho) => (trecho.replace(/\D/g, '').length >= 8 ? REMOVIDO : trecho));
  if (!nomes.size) return limpo;
  // Nome de pessoa: palavra a palavra; "[removido]" seguidos viram um só.
  return limpo
    .replace(/[\p{L}\p{M}\p{N}]+/gu, (palavra) => (nomes.has(normalizar(palavra)) ? REMOVIDO : palavra))
    .replace(/\[removido\](?:\s+\[removido\])+/g, REMOVIDO);
}

/**
 * Nomes dos itens de material da lista da obra, para a IA casar o que leu (sem repetir, no máximo 300).
 * Vai só o nome do item: nada de preço, quantidade, pessoa ou loja.
 * @param {object[]} itens
 * @returns {string[]}
 */
export function nomesDaLista(itens, catalogo = null) {
  const vistos = new Set();
  const saida = [];
  const por = (bruto) => {
    const nome = limparParaIA(String(bruto || '').replace(/\s+/g, ' ').trim()).slice(0, NOME_MAXIMO);
    const chave = normalizar(nome);
    if (!nome || vistos.has(chave)) return;
    vistos.add(chave);
    saida.push(nome);
  };
  for (const item of itens || []) {
    if (!itemAtivo(item) || item.categoria === 'mao-de-obra') continue;
    por(item.descricao);
    if (saida.length >= 300) return saida;
  }
  // Depois da lista da obra, os nomes do catálogo de materiais (a IA usa os mesmos nomes; a lista da obra vem antes).
  const materiais = catalogo && Array.isArray(catalogo.materiais) ? catalogo.materiais : (Array.isArray(catalogo) ? catalogo : []);
  for (const m of materiais) {
    if (saida.length >= 300) break;
    if (m && typeof m.nome === 'string') por(m.nome);
  }
  return saida;
}

/**
 * Confere, campo por campo, as linhas que a IA devolveu. Fica só o que passa:
 * nome (texto com letra, até 120 caracteres, sem sinal de controle), quantidade (número maior que zero e até
 * QUANTIDADE_MAXIMA; aceita "10" ou "2,5" em texto), unidade (só da lista de unidades conhecidas; outra vira '').
 * Qualquer outro campo é ignorado. No máximo LINHAS_MAXIMAS linhas.
 * @param {unknown} linhas
 * @returns {Array<{nome: string, quantidade: number, unidade: string}>}
 */
export function validarLinhasDaIA(linhas) {
  if (!Array.isArray(linhas)) return [];
  const saida = [];
  for (const l of linhas.slice(0, 200)) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) continue;
    const nome = typeof l.nome === 'string'
      ? l.nome.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NOME_MAXIMO)
      : '';
    if (!nome || !/\p{L}/u.test(nome)) continue;
    let q = null;
    if (typeof l.quantidade === 'number') q = l.quantidade;
    else if (typeof l.quantidade === 'string' && l.quantidade.trim().length <= 20) q = lerQuantidade(l.quantidade.trim());
    const unidade = typeof l.unidade === 'string' ? unidadeConhecida(l.unidade.slice(0, 30)) : '';
    // quantidade null: a conferência da IA viu que o número não estava no texto; a linha fica para a pessoa escrever
    if (l.quantidade === null) {
      saida.push({ nome, quantidade: null, unidade });
      if (saida.length >= LINHAS_MAXIMAS) break;
      continue;
    }
    if (q === null || !Number.isFinite(q) || q <= 0 || q > QUANTIDADE_MAXIMA) continue;
    saida.push({ nome, quantidade: arredondarQuantidade(q), unidade });
    if (saida.length >= LINHAS_MAXIMAS) break;
  }
  return saida;
}

/**
 * Linhas do pedido organizado a partir da resposta da IA (já conferida por validarLinhasDaIA): casadas com a lista
 * da obra pela mesma regra do leitor, com a marca `lidoPelaIA` (a tela mostra "lido pela IA, confira").
 * @param {Array<{nome: string, quantidade: number, unidade: string}>} validas
 * @param {object[]} itens
 */
export function linhasDaIA(validas, itens, catalogo = null) {
  return (validas || [])
    .map((l) => ({ ...montarLinha({ nome: l.nome, quantidade: l.quantidade, unidade: l.unidade }, itens, catalogo), lidoPelaIA: true }))
    .filter((l) => !grandeDemais(l));
}
