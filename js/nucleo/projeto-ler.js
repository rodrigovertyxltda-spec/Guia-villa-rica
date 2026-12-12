// Leitura dos projetos de engenharia (estrutural, elétrico, hidráulico) e do memorial: as partes comuns.
// - números no jeito do Brasil ("1.234,56", "12,5", "245.60") e unidades ("m2", "M²", "pç", "ml");
// - bitola de aço em mm ou em polegada ("5/16\"" = 8 mm) e a massa por metro das barras (NBR 7480);
// - o texto de entrada em linhas: o texto do PDF (js/nucleo/pdf-ler.js, textoDoPdf: uma linha por troca de posição,
//   então a tabela do PDF costuma vir uma célula por linha), texto solto, ou os TEXT/MTEXT do DXF remontados em
//   linhas da tabela pela altura (y) e em ordem da esquerda para a direita (x);
// - a "lista de materiais" (descrição, unidade, quantidade) numa linha só ou com uma célula por linha;
// - a contagem dos blocos (INSERT) e a soma das linhas por camada do DXF, em metros ($INSUNITS);
// - a consolidação: a mesma medida achada em duas fontes fica com a melhor (tabela > texto > desenho > IA), com aviso
//   quando elas não batem.
// Puro e determinístico: nada de rede, de DOM ou de relógio. Nenhum número é inventado: o que não foi lido vai para
// `naoLido` com o motivo.

/** Máximo de linhas e de letras por linha que os leitores olham. */
export const LIMITE_DE_LINHAS = 40000;
const LETRAS_POR_LINHA = 300;

/** Origem e confiança que uma medição pode ter. */
export const ORIGENS = Object.freeze(['tabela', 'desenho', 'texto', 'ia']);
export const CONFIANCAS = Object.freeze(['alta', 'media', 'baixa']);

export function semAcento(t) {
  return String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Maiúsculas, sem acento, sem espaço repetido (para as comparações). */
export function normal(t) {
  return semAcento(t).toUpperCase().replace(/[º°]/g, 'O').replace(/\s+/g, ' ').trim();
}

/** Um número no texto (o primeiro), como fragmento de expressão regular. */
export const NUM = '(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d{1,3}(?:,\\d{3})+\\.\\d+|\\d+(?:[.,]\\d+)?)';

/**
 * Um número escrito no jeito do Brasil (ou do programa de desenho): "1.234,56" → 1234.56; "1,234.5" → 1234.5;
 * "12,5" → 12.5; "245.60" → 245.6; "1.234" → 1234 (milhar) quando `milhar` (o padrão), senão 1.234.
 * @param {string|number} texto
 * @param {{milhar?: boolean}} [o]
 * @returns {number|null}
 */
export function lerNumeroBr(texto, o = {}) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null;
  const t = String(texto ?? '').trim().replace(/\s+/g, '');
  if (!/^[+-]?\d[\d.,]*$/.test(t)) return null;
  const milhar = o.milhar !== false;
  let n;
  const pontos = (t.match(/\./g) || []).length;
  const virgulas = (t.match(/,/g) || []).length;
  if (pontos && virgulas) {
    n = t.lastIndexOf(',') > t.lastIndexOf('.') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t.replace(/,/g, ''));
  } else if (virgulas) {
    n = virgulas > 1 ? Number(t.replace(/,/g, '')) : Number(t.replace(',', '.'));
  } else if (pontos > 1) {
    n = Number(t.replace(/\./g, ''));
  } else if (pontos === 1 && milhar && /^\d{1,3}\.\d{3}$/.test(t.replace(/^[+-]/, ''))) {
    n = Number(t.replace('.', ''));
  } else {
    n = Number(t);
  }
  return Number.isFinite(n) ? n : null;
}

const UNIDADES = [
  [/^(M²|M2|MQ|M\^2)$/, 'm²'],
  [/^(M³|M3|M\^3)$/, 'm³'],
  [/^(KG|KGS|QUILOS?|KGF)$/, 'kg'],
  [/^(M|ML|MT|MTS|METROS?|M\.L\.?)$/, 'm'],
  [/^(UN|UND|UNID|UNIDADES?|U|PC|PCS|PCA|PECAS?|PÇ|PÇS|PÇA|CJ|CONJ|CONJUNTO|JG|JOGO|PT|PTO|PTOS|PONTOS?)$/, 'un'],
  [/^(L|LT|LTS|LITROS?)$/, 'L'],
  [/^(BR|BARRAS?|BARRA 12 ?M|VARAS?)$/, 'barra'],
];

/**
 * A unidade escrita, na forma do app ('m', 'm²', 'm³', 'kg', 'un', 'L', 'barra'); null quando não é unidade.
 * @param {string} texto
 */
export function unidadeCanonica(texto) {
  const t = normal(texto).replace(/\.$/, '').replace(/\s+/g, ' ');
  if (!t) return null;
  const sem = t.replace('Ç', 'C');
  for (const [re, u] of UNIDADES) if (re.test(t) || re.test(sem)) return u;
  return null;
}

/** Bitolas do aço CA-50 e CA-60 (mm). */
export const BITOLAS = Object.freeze([4.2, 5, 6, 6.3, 8, 10, 12.5, 16, 20, 25]);

/** Massa nominal por metro de cada bitola (kg/m, NBR 7480). */
export const MASSA_POR_METRO = Object.freeze({ 4.2: 0.109, 5: 0.154, 6: 0.222, 6.3: 0.245, 8: 0.395, 10: 0.617, 12.5: 0.963, 16: 1.578, 20: 2.466, 25: 3.853 });

/** Comprimento da barra de aço vendida (m). */
export const BARRA_DE_ACO_M = 12;

const POLEGADAS = Object.freeze({ '3/16': 5, '1/4': 6.3, '5/16': 8, '3/8': 10, '1/2': 12.5, '5/8': 16, '3/4': 20, '1': 25 });

/**
 * A bitola do aço em mm, escrita em mm ("6.3", "Ø8", "10,0 mm", "ø 12.5") ou em polegada ("5/16\"", "1/4"):
 * só as bitolas comerciais. null quando não é bitola.
 * @param {string} texto
 */
export function bitolaDoAco(texto) {
  const t = normal(texto).replace(/(%%C|Ø|⌀|O\/|DIAM\.?|PHI|FI)\s*/g, '').replace(/\s+/g, '');
  const pol = t.match(/^(\d\/\d{1,2}|1)(?:"|''|POL|POLEGADAS?)?(?:\(?\d{1,2}[.,]?\d?MM\)?)?$/);
  if (pol && POLEGADAS[pol[1]] !== undefined && (pol[1] !== '1' || /"|POL/.test(t))) return POLEGADAS[pol[1]];
  const mm = t.match(/^(\d{1,2}(?:[.,]\d{1,2})?)(?:MM)?$/);
  if (!mm) return null;
  const n = Number(mm[1].replace(',', '.'));
  if (n === 6.25 || n === 6.35) return 6.3;
  if (n === 12.7) return 12.5;
  return BITOLAS.includes(n) ? n : null;
}

/** Texto curto e seguro para mostrar de onde veio o número: sem controle, sem marcação, sem documento ou telefone. */
export function trechoSeguro(texto) {
  return String(texto ?? '')
    .replace(/[\u0000-\u001f\u007f<>{}`]/g, ' ')
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*/gu, '…')
    .replace(/\b\d{2,3}\.?\d{3}\.?\d{3}\s*[/-]\s*\d{2,4}(?:-?\d{2})?\b/g, '…')
    .replace(/\(?\+?\d(?:[ .()-]{0,2}\d){8,}/g, '…')
    // Nome de pessoa e endereço depois do rótulo ("Proprietário: …", "Sr. …", "Endereço: …").
    .replace(/\b(propriet[aá]ri[oa]|cliente|requerente|respons[aá]vel(?:\s+t[eé]cnico)?|autor(?:\s+do\s+projeto)?|sra?\.|eng\.?|arq\.?|endere[cç]o|rua|av\.|avenida)(\s*[:.-]?\s*)[^,;|]*/giu, '$1$2…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * As linhas do texto: string (quebra de linha), lista de strings (textoDoPdf) ou nada.
 * @param {string|string[]|null|undefined} entrada
 * @returns {string[]}
 */
export function linhasDoTexto(entrada) {
  const bruto = Array.isArray(entrada) ? entrada : typeof entrada === 'string' ? entrada.split(/\r?\n/) : [];
  const saida = [];
  for (const l of bruto) {
    if (saida.length >= LIMITE_DE_LINHAS) break;
    if (typeof l !== 'string' && typeof l !== 'number') continue;
    const t = String(l).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').replace(/\u00a0/g, ' ').replace(/ {3,}/g, '  ').trim().slice(0, LETRAS_POR_LINHA);
    if (t) saida.push(t);
  }
  return saida;
}

/** As células de uma linha: separadas por "|", tabulação, ";" ou dois espaços ou mais. */
export function celulasDaLinha(linha) {
  return String(linha ?? '').split(/\s*[|\t;]\s*|\s{2,}/).map((c) => c.trim()).filter(Boolean);
}

/**
 * Os textos do DXF (entidadesDoDxf) em linhas de tabela: os TEXT na mesma altura (y, com folga de 60% da altura da
 * letra) viram uma linha, da esquerda para a direita, com " | " entre as células; textos muito afastados na mesma
 * altura (mais de 15 alturas de letra) são de outra tabela e viram outra linha. Cada parágrafo do MTEXT é uma linha.
 * @param {Array<{tipo: string, x: number, y: number, texto: string, partes?: string[], altura?: number}>} textos
 * @returns {string[]}
 */
export function linhasDosTextosDoDxf(textos) {
  const lista = (Array.isArray(textos) ? textos : []).slice(0, 20000);
  const simples = lista.filter((t) => t.tipo !== 'MTEXT' && t.texto);
  const alturas = simples.map((t) => Number(t.altura) || 0).filter((h) => h > 0).sort((a, b) => a - b);
  let h = alturas.length ? alturas[Math.floor(alturas.length / 2)] : 0;
  if (!(h > 0)) {
    const ys = simples.map((t) => t.y);
    const faixa = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
    h = faixa > 0 ? faixa / 200 : 1;
  }
  const ordem = [...simples].sort((a, b) => b.y - a.y || a.x - b.x);
  const grupos = [];
  for (const t of ordem) {
    const g = grupos.length ? grupos[grupos.length - 1] : null;
    if (g && Math.abs(g.y - t.y) <= 0.6 * h) g.itens.push(t);
    else grupos.push({ y: t.y, itens: [t] });
  }
  const saida = [];
  const comY = [];
  for (const g of grupos) {
    g.itens.sort((a, b) => a.x - b.x);
    let atual = [];
    let ultimoX = null;
    for (const t of g.itens) {
      if (ultimoX !== null && t.x - ultimoX > 15 * h * Math.max(1, Math.min(4, String(atual[atual.length - 1]?.texto || '').length / 4))) {
        comY.push({ y: g.y, x: atual[0].x, texto: atual.map((a) => a.texto).join(' | ') });
        atual = [];
      }
      atual.push(t);
      ultimoX = t.x;
    }
    if (atual.length) comY.push({ y: g.y, x: atual[0].x, texto: atual.map((a) => a.texto).join(' | ') });
  }
  // As linhas de cada tabela juntas: primeiro pela coluna de começo (x), depois de cima para baixo.
  const colunas = [];
  for (const l of comY) {
    let c = colunas.find((k) => Math.abs(k.x - l.x) <= 40 * h);
    if (!c) { c = { x: l.x, linhas: [] }; colunas.push(c); }
    c.linhas.push(l);
  }
  for (const c of colunas) for (const l of c.linhas) saida.push(l.texto);
  for (const t of lista) {
    if (t.tipo !== 'MTEXT') continue;
    for (const p of Array.isArray(t.partes) && t.partes.length ? t.partes : [t.texto]) if (p) saida.push(p);
  }
  return linhasDoTexto(saida);
}

/**
 * As linhas que importam do texto: as do PDF, do texto solto e do DXF juntas (cada uma pode faltar).
 * @param {{texto?: string|string[], entidades?: {textos?: object[]}}} entrada
 */
export function linhasDaEntrada(entrada = {}) {
  const daqui = linhasDoTexto(entrada.texto);
  const doDxf = entrada.entidades && entrada.entidades.ok !== false ? linhasDosTextosDoDxf(entrada.entidades.textos) : [];
  return [...daqui, ...doDxf].slice(0, LIMITE_DE_LINHAS);
}

// ───────────────────────── lista de materiais ─────────────────────────

const UNIDADE_RE = '(?:m²|m2|m³|m3|kg|ml|mts?|m|un|und|unid|pç|pçs|pc|pcs|pça|peças?|cj|jg|br|barras?|pt|pto|ptos|l|lts?|litros?)\\.?';
const LINHA_DESC_UN_QTD = new RegExp(`^(?:\\d{1,3}(?:\\.\\d{1,2})?[\\s.)-]+)?(.*?[A-Za-zÀ-ÿ].*?)\\s+(${UNIDADE_RE})\\s*[:=]?\\s*(${NUM})$`, 'i');
const LINHA_DESC_QTD_UN = new RegExp(`^(?:\\d{1,3}(?:\\.\\d{1,2})?[\\s.)-]+)?(.*?[A-Za-zÀ-ÿ].*?)\\s*[:=-]?\\s+(${NUM})\\s*(${UNIDADE_RE})$`, 'i');
const LINHA_QTD_UN_DESC = new RegExp(`^(${NUM})\\s*(${UNIDADE_RE})\\s+(?:de\\s+)?(.*[A-Za-zÀ-ÿ].*)$`, 'i');

function ehSoNumero(t) {
  return new RegExp(`^${NUM}$`).test(String(t).trim());
}

/** Descrição de item (tem letras e não é só unidade nem cabeçalho de tabela). */
function pareceDescricao(t) {
  const s = String(t).trim();
  if (s.length < 3 || !/[A-Za-zÀ-ÿ]{3,}/.test(s)) return false;
  if (unidadeCanonica(s)) return false;
  if (/^(ITEM|DESCRI|DISCRIMINA|QUANT|QTD|QTDE|UNID|UN\.?$|TOTAL GERAL|OBS)/i.test(semAcento(s))) return false;
  return true;
}

/**
 * Os itens de uma "lista de materiais": descrição, unidade e quantidade, com a linha de origem. Aceita a linha
 * inteira ("Tomada 2P+T 10A  un  25", "Cabo 2,5 mm² 300 m", "25 un tomada", "Tomada | un | 25") e a tabela do PDF
 * com uma célula por linha (descrição, depois a unidade e a quantidade nas até 4 linhas de baixo).
 * @param {string[]} linhas
 * @returns {Array<{descricao: string, unidade: string, quantidade: number, trecho: string}>}
 */
export function itensDaLista(linhas) {
  const lista = linhasDoTexto(linhas);
  const saida = [];
  const usadas = new Set();
  for (let i = 0; i < lista.length && saida.length < 2000; i += 1) {
    if (usadas.has(i)) continue;
    const linha = lista[i];
    const cel = celulasDaLinha(linha);
    let item = null;
    if (cel.length >= 3) {
      // Tabela na linha: a descrição é a célula mais longa com letras; a unidade, a célula de unidade; a quantidade,
      // o número logo depois da unidade (ou logo antes).
      const iu = cel.findIndex((c, k) => k > 0 && unidadeCanonica(c));
      const desc = cel.filter((c) => pareceDescricao(c)).sort((a, b) => b.length - a.length)[0];
      if (iu > 0 && desc) {
        const depois = cel.slice(iu + 1).find(ehSoNumero);
        const antes = [...cel.slice(0, iu)].reverse().find(ehSoNumero);
        const q = lerNumeroBr(depois ?? antes);
        if (q !== null) item = { descricao: desc, unidade: unidadeCanonica(cel[iu]), quantidade: q };
      }
    }
    if (!item) {
      const t = cel.join(' ');
      let m = t.match(LINHA_DESC_UN_QTD);
      if (m && pareceDescricao(m[1])) item = { descricao: m[1], unidade: unidadeCanonica(m[2]), quantidade: lerNumeroBr(m[3]) };
      else if ((m = t.match(LINHA_DESC_QTD_UN)) && pareceDescricao(m[1]) && !/\d\s*[xX×]\s*$/.test(m[1])) item = { descricao: m[1], unidade: unidadeCanonica(m[3]), quantidade: lerNumeroBr(m[2]) };
      else if ((m = t.match(LINHA_QTD_UN_DESC)) && pareceDescricao(m[3])) item = { descricao: m[3], unidade: unidadeCanonica(m[2]), quantidade: lerNumeroBr(m[1]) };
    }
    if (!item && pareceDescricao(linha) && cel.length <= 2) {
      // Uma célula por linha: a unidade e a quantidade nas linhas de baixo, antes da próxima descrição.
      let un = null;
      let q = null;
      let iu = -1;
      let ate = i;
      const proximas = [];
      for (let k = i + 1; k < Math.min(lista.length, i + 5); k += 1) {
        if (pareceDescricao(lista[k])) break;
        proximas.push(k);
      }
      for (const k of proximas) if (un === null && unidadeCanonica(lista[k])) { un = unidadeCanonica(lista[k]); iu = k; }
      if (un) {
        const depois = proximas.find((k) => k > iu && ehSoNumero(lista[k]));
        const antes = [...proximas].reverse().find((k) => k < iu && ehSoNumero(lista[k]));
        const k = depois ?? antes;
        if (k !== undefined) {
          q = lerNumeroBr(lista[k]);
          ate = Math.max(k, iu);
          for (const j of proximas) if (j <= ate) usadas.add(j);
        }
      }
      if (un && q !== null) item = { descricao: linha, unidade: un, quantidade: q, trecho: lista.slice(i, ate + 1).join(' ') };
    }
    if (item && item.unidade && Number.isFinite(item.quantidade) && item.quantidade > 0) {
      saida.push({ descricao: item.descricao.replace(/\s+/g, ' ').trim().slice(0, 120), unidade: item.unidade, quantidade: item.quantidade, trecho: trechoSeguro(item.trecho || linha) });
    }
  }
  return saida;
}

// ───────────────────────── o desenho do DXF ─────────────────────────

/** Comprimento de uma polilinha (m, já no fator) e de um arco. */
function comprimentoDaPolilinha(p, fator) {
  let s = 0;
  const pts = p.pontos || [];
  for (let i = 0; i + 1 < pts.length; i += 1) s += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  if (p.fechada && pts.length > 2) s += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  return s * fator;
}

function comprimentoDoArco(a, fator) {
  const r = Number(a.raio) || 0;
  let d = (Number(a.angulo2) || 0) - (Number(a.angulo1) || 0);
  while (d <= 0) d += 360;
  return r > 0 ? ((r * Math.PI * d) / 180) * fator : 0;
}

/**
 * Soma, por camada, os comprimentos (m) das linhas, polilinhas e arcos cuja camada passa no teste.
 * @param {object} ent entidadesDoDxf
 * @param {(camada: string) => boolean} filtro
 * @returns {Map<string, number>} camada → metros
 */
export function metrosPorCamada(ent, filtro) {
  const mapa = new Map();
  if (!ent || ent.ok === false) return mapa;
  const f = Number(ent.fator) || 1;
  const somar = (camada, m) => {
    if (!(m > 0) || !filtro(camada || '')) return;
    mapa.set(camada, (mapa.get(camada) || 0) + m);
  };
  for (const l of ent.linhas || []) somar(l.camada, Math.hypot(l.x2 - l.x, l.y2 - l.y) * f);
  for (const p of ent.polilinhas || []) somar(p.camada, comprimentoDaPolilinha(p, f));
  for (const a of ent.arcos || []) somar(a.camada, comprimentoDoArco(a, f));
  return mapa;
}

/**
 * Conta os blocos (INSERT) do DXF pela regra de cada chave: pelo nome do bloco e, quando o nome não diz nada (nomes
 * automáticos como "A$C12", "*U3"), pela camada.
 * @param {object} ent entidadesDoDxf
 * @param {Array<{chave: string, nome: RegExp, camada?: RegExp, nao?: RegExp}>} regras na ordem de preferência
 * @returns {Map<string, {quantidade: number, nomes: Set<string>}>}
 */
export function contarBlocos(ent, regras) {
  const mapa = new Map();
  if (!ent || ent.ok === false) return mapa;
  for (const b of (ent.blocos || []).slice(0, 20000)) {
    const nome = normal(b.nome).replace(/[_-]+/g, ' ');
    const camada = normal(b.camada).replace(/[_-]+/g, ' ');
    const automatico = !nome || /^(\*|A\$C|BLOCO ?\d|BLOCK ?\d|\d+$)/.test(nome);
    let achou = null;
    for (const r of regras) {
      if (r.nao && (r.nao.test(nome) || r.nao.test(camada))) continue;
      if (r.nome.test(nome) || (automatico && r.camada && r.camada.test(camada))) { achou = r; break; }
    }
    if (!achou) continue;
    const atual = mapa.get(achou.chave) || { quantidade: 0, nomes: new Set() };
    atual.quantidade += 1;
    if (atual.nomes.size < 4) atual.nomes.add(b.nome || b.camada);
    mapa.set(achou.chave, atual);
  }
  return mapa;
}

// ───────────────────────── medições e consolidação ─────────────────────────

const PESO_DA_ORIGEM = Object.freeze({ tabela: 4, texto: 3, desenho: 2, ia: 1 });
const PESO_DA_CONFIANCA = Object.freeze({ alta: 3, media: 2, baixa: 1 });

/** Arredonda pela unidade: un inteiro; o resto com 2 casas. */
export function arredondar(n, unidade) {
  if (unidade === 'un') return Math.round(n);
  return Math.round(n * 100) / 100;
}

/**
 * Monta uma medição (o contrato dos leitores).
 * @returns {{chave: string, nome: string, quantidade: number, unidade: string, origem: string, confianca: string, trecho?: string}}
 */
export function medicao(chave, nome, quantidade, unidade, origem, confianca, trecho) {
  const m = { chave, nome, quantidade: arredondar(quantidade, unidade), unidade, origem, confianca };
  if (trecho) m.trecho = trechoSeguro(trecho);
  return m;
}

/**
 * A mesma chave achada em mais de uma fonte: fica a melhor (origem tabela > texto > desenho > IA, depois a
 * confiança); quando as outras dão mais de 15% de diferença, um aviso. Ordem estável pela lista de chaves.
 * @param {object[]} medicoes
 * @param {string[]} avisos (recebe os avisos)
 * @param {string[]} [ordem] as chaves na ordem de saída
 */
export function consolidar(medicoes, avisos, ordem = []) {
  const porChave = new Map();
  for (const m of medicoes) {
    if (!porChave.has(m.chave)) porChave.set(m.chave, []);
    porChave.get(m.chave).push(m);
  }
  const saida = [];
  for (const lista of porChave.values()) {
    lista.sort((a, b) => PESO_DA_ORIGEM[b.origem] - PESO_DA_ORIGEM[a.origem] || PESO_DA_CONFIANCA[b.confianca] - PESO_DA_CONFIANCA[a.confianca]);
    const melhor = lista[0];
    for (const outra of lista.slice(1)) {
      if (outra.origem === melhor.origem) continue;
      const dif = Math.abs(outra.quantidade - melhor.quantidade) / Math.max(melhor.quantidade, 1e-9);
      if (dif > 0.15) avisos.push(`${melhor.nome}: ${nomeDaOrigem(melhor.origem)} dá ${formatar(melhor.quantidade)} ${melhor.unidade} e ${nomeDaOrigem(outra.origem)} dá ${formatar(outra.quantidade)} ${outra.unidade}. Ficou o primeiro.`);
    }
    saida.push(melhor);
  }
  const pos = new Map(ordem.map((c, i) => [c, i]));
  return saida.sort((a, b) => (pos.get(a.chave) ?? 9999) - (pos.get(b.chave) ?? 9999) || a.chave.localeCompare(b.chave));
}

function nomeDaOrigem(o) {
  return { tabela: 'a tabela', texto: 'o texto', desenho: 'o desenho', ia: 'a IA' }[o] || o;
}

/** Número para a tela: 1.234,5 */
export function formatar(n) {
  return Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

// ───────────────────────── número depois do rótulo ─────────────────────────

/**
 * O número com a unidade que vem depois do rótulo: na mesma linha ("VOLUME DE CONCRETO = 4,85 m³") ou nas linhas de
 * baixo (a tabela do PDF com uma célula por linha: "Volume (m³)" e, embaixo, "4,85"). Quando a unidade está no rótulo,
 * o número da linha de baixo pode vir sem ela.
 * @param {string[]} lista
 * @param {number} i a linha do rótulo
 * @param {RegExp} unidade a unidade aceita, em maiúsculas sem acento (ex.: /M3|M³/)
 * @param {{proximas?: number, depoisDe?: number}} [o] depoisDe: posição na linha i onde o rótulo acaba
 * @returns {{valor: number, trecho: string}|null}
 */
export function numeroDoRotulo(lista, i, unidade, o = {}) {
  const proximas = o.proximas ?? 2;
  const linha = String(lista[i] ?? '');
  const resto = linha.slice(o.depoisDe ?? 0);
  const re = new RegExp(`(${NUM})\\s*(?:${unidade.source})(?![A-Z0-9])`, 'g');
  const n = normal(resto).replace(/M²/g, 'M2').replace(/M³/g, 'M3');
  const achados = [...n.matchAll(re)];
  if (achados.length) {
    const v = lerNumeroBr(achados[achados.length - 1][1]);
    if (v !== null) return { valor: v, trecho: linha };
  }
  const rotuloTemUnidade = new RegExp(`(?:\\(|\\[|\\s|^)(?:${unidade.source})(?:\\)|\\]|\\s|:|$)`).test(normal(linha).replace(/M²/g, 'M2').replace(/M³/g, 'M3'));
  const semNumero = !new RegExp(NUM).test(normal(resto).replace(new RegExp(unidade.source, 'g'), ''));
  for (let k = i + 1; k <= Math.min(lista.length - 1, i + proximas); k += 1) {
    const t = normal(lista[k]).replace(/M²/g, 'M2').replace(/M³/g, 'M3');
    const comUnidade = t.match(new RegExp(`^[=:]?\\s*(${NUM})\\s*(?:${unidade.source})$`));
    if (comUnidade) return { valor: lerNumeroBr(comUnidade[1]), trecho: `${linha} ${lista[k]}` };
    const so = t.match(new RegExp(`^[=:]?\\s*(${NUM})$`));
    if (so && rotuloTemUnidade && semNumero) return { valor: lerNumeroBr(so[1]), trecho: `${linha} ${lista[k]}` };
    if (/[A-Z]{3,}/.test(t)) break;
  }
  return null;
}
