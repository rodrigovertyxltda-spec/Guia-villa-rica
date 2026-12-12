// Leitura do texto de uma planta em PDF vetorial (levantamento pela planta): o PDF que o AutoCAD e os outros
// programas de desenho exportam traz os nomes dos cômodos, as áreas ("A=23,50m²") e os códigos de porta e janela
// ("P.M. 80X210", "JVB - 1.00X0.70") como texto. O app lê esse texto sem IA:
// - os objetos do arquivo, também os de dentro de "object streams";
// - os fluxos comprimidos em FlateDecode, abertos com DecompressionStream('deflate') (navegador e Node);
// - os operadores de texto (Tj, TJ, ' e ") com a fonte do momento (Tf): a tabela ToUnicode da fonte quando existe
//   (fontes Type0/CID de 2 bytes, como as do AutoCAD) e, sem ela, um byte por letra (WinAnsi);
// - PDF escaneado (só imagem), texto desenhado em traços (fonte SHX) ou fonte sem tabela: não há texto para ler e a
//   tela oferece a foto com IA ou a tabela à mão.
// Limites: arquivo até 25 MB, 4.000 objetos com fluxo, 40 MB abertos no total, 400.000 letras de texto.
// Depois, levantamentoDoTextoDoPdf (puro) tira do texto os cômodos (nome + área), as portas e as janelas.

export const LIMITE_DO_PDF = 25 * 1024 * 1024;
const LIMITE_DE_FLUXOS = 4000;
const LIMITE_ABERTO = 40 * 1024 * 1024;
const LIMITE_POR_FLUXO = 12 * 1024 * 1024;
const LIMITE_DE_LETRAS = 400000;
const LIMITE_DE_LINHAS = 40000;

/** Bytes para texto de 1 byte por letra (sem trocar nada: a posição de cada byte é a mesma). */
function emTexto(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return s;
}

function emBytes(texto) {
  const b = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i += 1) b[i] = texto.charCodeAt(i) & 0xff;
  return b;
}

/** Abre um fluxo FlateDecode; null quando não abre ou passa do limite. */
async function inflar(bytes, limite) {
  if (typeof DecompressionStream === 'undefined') return null;
  const partes = [];
  let total = 0;
  try {
    const ds = new DecompressionStream('deflate');
    const escritor = ds.writable.getWriter();
    escritor.write(bytes).catch(() => {});
    escritor.close().catch(() => {});
    const leitor = ds.readable.getReader();
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      total += value.length;
      if (total > limite) {
        leitor.cancel().catch(() => {});
        return null;
      }
      partes.push(value);
    }
  } catch {
    // Lixo depois do fim (comum no PDF): fica o que já abriu.
    if (!total) return null;
  }
  const saida = new Uint8Array(total);
  let p = 0;
  for (const parte of partes) { saida.set(parte, p); p += parte.length; }
  return saida;
}

/** Os objetos do arquivo: { num, dict, dados (texto do fluxo cru) | null }. */
function objetos(s) {
  const lista = [];
  const re = /(\d+)\s+\d+\s+obj\b/g;
  let m;
  while ((m = re.exec(s)) && lista.length < 100000) {
    const inicio = m.index + m[0].length;
    const fim = s.indexOf('endobj', inicio);
    if (fim < 0) break;
    const corpo = s.slice(inicio, fim);
    const k = corpo.search(/stream\r?\n/);
    if (k >= 0 && corpo.lastIndexOf('>>', k) >= 0) {
      const dict = corpo.slice(0, k);
      const comeco = k + corpo.slice(k).match(/stream\r?\n/)[0].length;
      let termino = corpo.lastIndexOf('endstream');
      const tamanho = dict.match(/\/Length\s+(\d+)\b(?!\s+\d+\s+R)/);
      if (tamanho && comeco + Number(tamanho[1]) <= corpo.length) termino = comeco + Number(tamanho[1]);
      lista.push({ num: Number(m[1]), dict, dados: termino > comeco ? corpo.slice(comeco, termino).replace(/\r?\n$/, '') : '' });
    } else {
      lista.push({ num: Number(m[1]), dict: corpo, dados: null });
    }
    re.lastIndex = fim;
  }
  return lista;
}

/** O conteúdo do fluxo, aberto (sem filtro ou FlateDecode sem preditor); null nos outros. */
async function abrirFluxo(obj, conta) {
  if (obj.dados === null) return null;
  const filtro = obj.dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/);
  const nomes = filtro ? filtro[1].match(/\/\w+/g) || [] : [];
  if (nomes.length > 1 || (nomes.length === 1 && nomes[0] !== '/FlateDecode')) return null;
  if (/\/Predictor\s+([2-9]|1\d)/.test(obj.dict)) return null;
  if (!nomes.length) return obj.dados;
  if (conta.aberto >= LIMITE_ABERTO) return null;
  const saida = await inflar(emBytes(obj.dados), Math.min(LIMITE_POR_FLUXO, LIMITE_ABERTO - conta.aberto));
  if (!saida) return null;
  conta.aberto += saida.length;
  return emTexto(saida);
}

/** Tabela ToUnicode: código → texto. */
export function lerCMap(texto) {
  const mapa = new Map();
  const hex = (h) => parseInt(h, 16);
  const utf16 = (h) => {
    let t = '';
    for (let i = 0; i + 4 <= h.length; i += 4) t += String.fromCharCode(hex(h.slice(i, i + 4)));
    if (!t && h.length) t = String.fromCharCode(hex(h));
    return t;
  };
  let bytes = 1;
  const faixa = texto.match(/begincodespacerange\s*<([0-9A-Fa-f]+)>/);
  if (faixa) bytes = Math.max(1, Math.round(faixa[1].length / 2));
  for (const bloco of texto.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const par of bloco[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g)) {
      if (mapa.size > 65536) break;
      mapa.set(hex(par[1]), utf16(par[2]));
      bytes = Math.max(bytes, Math.round(par[1].length / 2));
    }
  }
  for (const bloco of texto.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const r of bloco[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<[0-9A-Fa-f]*>|\[[^\]]*\])/g)) {
      const a = hex(r[1]);
      const b = Math.min(hex(r[2]), a + 65535);
      bytes = Math.max(bytes, Math.round(r[1].length / 2));
      if (r[3].startsWith('[')) {
        const lista = [...r[3].matchAll(/<([0-9A-Fa-f]*)>/g)].map((x) => utf16(x[1]));
        for (let c = a; c <= b && c - a < lista.length && mapa.size <= 65536; c += 1) mapa.set(c, lista[c - a]);
      } else {
        const destino = r[3].slice(1, -1);
        const base = hex(destino.slice(-4) || '0');
        const prefixo = utf16(destino.slice(0, -4));
        for (let c = a; c <= b && mapa.size <= 65536; c += 1) mapa.set(c, prefixo + String.fromCharCode(base + (c - a)));
      }
    }
  }
  return { mapa, bytes };
}

const WIN_ANSI = Object.freeze({ 0x80: '€', 0x91: "'", 0x92: "'", 0x93: '"', 0x94: '"', 0x96: '-', 0x97: '-', 0x85: '...' });

function decodificar(bytes, fonte) {
  if (fonte && fonte.cmap) {
    const { mapa, bytes: largura } = fonte.cmap;
    let t = '';
    for (let i = 0; i + largura <= bytes.length; i += largura) {
      let codigo = 0;
      for (let k = 0; k < largura; k += 1) codigo = codigo * 256 + bytes.charCodeAt(i + k);
      t += mapa.get(codigo) ?? '';
    }
    return t;
  }
  if (fonte && fonte.dois) return ''; // fonte de 2 bytes sem tabela: não dá para ler
  let t = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const c = bytes.charCodeAt(i);
    t += WIN_ANSI[c] || (c >= 32 ? String.fromCharCode(c) : '');
  }
  return t;
}

/** Os textos de um fluxo de conteúdo, uma linha por troca de posição. */
function textosDoConteudo(c, fontes, nomes, saida) {
  let i = 0;
  const n = c.length;
  const pilha = [];
  let fonte = null;
  let linha = '';
  const soltar = () => {
    const t = linha.replace(/\s+/g, ' ').trim();
    if (t && saida.linhas.length < LIMITE_DE_LINHAS && saida.letras < LIMITE_DE_LETRAS) {
      saida.linhas.push(t);
      saida.letras += t.length;
    }
    linha = '';
  };
  while (i < n) {
    const ch = c[i];
    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f' || ch === '\0') { i += 1; continue; }
    if (ch === '%') { while (i < n && c[i] !== '\n' && c[i] !== '\r') i += 1; continue; }
    if (ch === '(') {
      let nivel = 1;
      let t = '';
      i += 1;
      while (i < n && nivel > 0) {
        const x = c[i];
        if (x === '\\') {
          const y = c[i + 1];
          if (/[0-7]/.test(y)) {
            let oct = '';
            let k = i + 1;
            while (k < n && oct.length < 3 && /[0-7]/.test(c[k])) { oct += c[k]; k += 1; }
            t += String.fromCharCode(parseInt(oct, 8) & 0xff);
            i = k;
            continue;
          }
          const esc = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[y];
          if (y === '\r' || y === '\n') { i += 2; continue; }
          t += esc !== undefined ? esc : y;
          i += 2;
          continue;
        }
        if (x === '(') nivel += 1;
        if (x === ')') { nivel -= 1; if (!nivel) break; }
        t += x;
        i += 1;
      }
      i += 1;
      pilha.push({ s: t });
      continue;
    }
    if (ch === '<' && c[i + 1] === '<') { i += 2; continue; }
    if (ch === '>' && c[i + 1] === '>') { i += 2; continue; }
    if (ch === '<') {
      const fim = c.indexOf('>', i);
      if (fim < 0) break;
      let h = c.slice(i + 1, fim).replace(/[^0-9A-Fa-f]/g, '');
      if (h.length % 2) h += '0';
      let t = '';
      for (let k = 0; k < h.length; k += 2) t += String.fromCharCode(parseInt(h.slice(k, k + 2), 16));
      pilha.push({ s: t });
      i = fim + 1;
      continue;
    }
    if (ch === '[') { pilha.push({ abre: true }); i += 1; continue; }
    if (ch === ']') {
      const arr = [];
      while (pilha.length && !pilha[pilha.length - 1].abre) arr.unshift(pilha.pop());
      pilha.pop();
      pilha.push({ arr });
      i += 1;
      continue;
    }
    if (ch === '/') {
      let k = i + 1;
      while (k < n && !/[\s/[\]()<>{}%]/.test(c[k])) k += 1;
      pilha.push({ nome: c.slice(i + 1, k) });
      i = k;
      continue;
    }
    let k = i;
    while (k < n && !/[\s/[\]()<>{}%]/.test(c[k])) k += 1;
    if (k === i) { i += 1; continue; }
    const palavra = c.slice(i, k);
    i = k;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(palavra)) { pilha.push({ num: Number(palavra) }); continue; }
    // operador
    if (palavra === 'Tf') {
      const nome = pilha.length >= 2 ? pilha[pilha.length - 2].nome : null;
      fonte = nome ? fontes.get(nomes.get(nome)) || null : null;
    } else if (palavra === 'Tj' || palavra === "'" || palavra === '"') {
      if (palavra !== 'Tj') soltar();
      const s = pilha[pilha.length - 1];
      if (s && s.s !== undefined) linha += decodificar(s.s, fonte);
    } else if (palavra === 'TJ') {
      const a = pilha[pilha.length - 1];
      if (a && a.arr) {
        for (const x of a.arr) {
          if (x.s !== undefined) linha += decodificar(x.s, fonte);
          else if (x.num !== undefined && x.num < -250) linha += ' ';
        }
      }
    } else if (palavra === 'ET' || palavra === 'Td' || palavra === 'TD' || palavra === 'Tm' || palavra === 'T*' || palavra === 'BT') {
      soltar();
    }
    pilha.length = 0;
    if (saida.letras >= LIMITE_DE_LETRAS) return;
  }
  soltar();
}

/**
 * O texto do PDF, linha por linha.
 * @param {Uint8Array|ArrayBuffer} entrada os bytes do arquivo
 * @returns {Promise<{ok: true, linhas: string[]} | {ok: false, motivo: 'grande'|'nao-e-pdf'|'sem-texto', texto: string}>}
 */
export async function textoDoPdf(entrada) {
  const bytes = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada || []);
  if (bytes.length > LIMITE_DO_PDF) return { ok: false, motivo: 'grande', texto: 'O PDF passa de 25 MB. Mande só a folha da planta baixa.' };
  const s = emTexto(bytes);
  if (!s.startsWith('%PDF-') && s.indexOf('%PDF-') !== 0 && !s.slice(0, 1024).includes('%PDF-')) return { ok: false, motivo: 'nao-e-pdf', texto: 'Este arquivo não é um PDF.' };
  const conta = { aberto: 0 };
  const todos = objetos(s);
  const dicts = new Map(todos.map((o) => [o.num, o.dict]));
  const comFluxo = todos.filter((o) => o.dados !== null).slice(0, LIMITE_DE_FLUXOS);
  const abertos = new Map();
  // Os objetos de dentro dos "object streams".
  for (const o of comFluxo) {
    if (!/\/Type\s*\/ObjStm/.test(o.dict)) continue;
    const t = await abrirFluxo(o, conta);
    if (!t) continue;
    const quantos = Number((o.dict.match(/\/N\s+(\d+)/) || [])[1]) || 0;
    const primeiro = Number((o.dict.match(/\/First\s+(\d+)/) || [])[1]) || 0;
    const nums = t.slice(0, primeiro).trim().split(/\s+/).map(Number);
    for (let k = 0; k < Math.min(quantos, 20000) && 2 * k + 1 < nums.length; k += 1) {
      const ini = primeiro + nums[2 * k + 1];
      const fim = 2 * k + 3 < nums.length ? primeiro + nums[2 * k + 3] : t.length;
      if (!dicts.has(nums[2 * k])) dicts.set(nums[2 * k], t.slice(ini, fim));
    }
  }
  const porNumero = new Map(comFluxo.map((o) => [o.num, o]));
  // As fontes e a tabela ToUnicode de cada uma.
  const fontes = new Map();
  for (const [num, dict] of dicts) {
    if (!/\/Type\s*\/Font\b/.test(dict) || /\/Subtype\s*\/CIDFontType/.test(dict.slice(0, 120))) continue;
    const dois = /\/Subtype\s*\/Type0/.test(dict);
    const ref = dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    let cmap = null;
    if (ref && porNumero.has(Number(ref[1]))) {
      const t = await abrirFluxo(porNumero.get(Number(ref[1])), conta);
      if (t) cmap = lerCMap(t);
    }
    fontes.set(num, { dois, cmap: cmap && cmap.mapa.size ? cmap : null });
  }
  // O nome de cada fonte nos recursos (/R25 → objeto 10).
  const nomes = new Map();
  const lerNomes = (texto) => {
    for (const m of texto.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) if (!nomes.has(m[1]) && fontes.has(Number(m[2]))) nomes.set(m[1], Number(m[2]));
  };
  for (const dict of dicts.values()) {
    for (const m of dict.matchAll(/\/Font\s*(<<[^>]*>>|(\d+)\s+\d+\s+R)/g)) {
      if (m[2]) lerNomes(dicts.get(Number(m[2])) || '');
      else lerNomes(m[1]);
    }
  }
  const saida = { linhas: [], letras: 0 };
  for (const o of comFluxo) {
    if (/\/Type\s*\/(ObjStm|XRef|Metadata|EmbeddedFile)|\/Subtype\s*\/(Image|XML)|\/Length1|\/Length2/.test(o.dict)) continue;
    const t = await abrirFluxo(o, conta);
    if (!t || !/\bBT\b/.test(t)) continue;
    textosDoConteudo(t, fontes, nomes, saida);
    if (saida.letras >= LIMITE_DE_LETRAS) break;
  }
  if (!saida.linhas.length) {
    return { ok: false, motivo: 'sem-texto', texto: 'Este PDF não tem texto que o app consiga ler (pode ser imagem escaneada ou letra desenhada em traços).' };
  }
  return { ok: true, linhas: saida.linhas };
}

// ───────────────────────── do texto para o levantamento ─────────────────────────

const AREA = /\bA\s*=\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*m(?:²|2)?/i;
const IGNORAR = /(PERME|LOTE|OCUPAD|TOTAL|CONSTRU|TERRENO|CAL[CÇ]ADA|PASSEIO|ESCALA|COBERTURA|PROJE[CÇ]|QUADRA|AFASTAMENTO|RECUO|LOCA[CÇ][AÃ]O|PLANTA|SITUA[CÇ]|TAXA|COEFICIENTE|FACHADA|CORTE)/i;
const MEDIDA_DE_ESQUADRIA = /(\d{1,3}(?:[.,]\d{1,2})?)\s*m?\s*[xX×]\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*m?\b/g;

function semAcento(t) {
  return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function ehNome(t) {
  if (!t || t.length < 2 || t.length > 40) return false;
  if (!/[A-Za-zÀ-ÿ]{2,}/.test(t)) return false;
  if (IGNORAR.test(semAcento(t))) return false;
  if (/^[+-]\s*\d/.test(t) || /^(H|N|NV|PD)\s*=/i.test(t)) return false;
  if (/\d+\s*[xX×]\s*\d+/.test(t)) return false;
  return true;
}

/** "80" (cm) ou "0.80" / "1,50" (m) → metros. */
function emMetros(texto) {
  const n = Number(String(texto).replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  return /[.,]/.test(texto) ? n : n / 100;
}

/**
 * Do texto do PDF para o levantamento: os cômodos (o nome antes de "A=…m²"), as portas e as janelas pelos códigos
 * de esquadria ("80X210", "1.50X2.30", "JVB - 1.00X0.70"): janela quando o código vem com J (JVB, JVC, JAN...) ou a
 * altura é menor que 1,80 m; porta nos outros. Área do lote, permeável, ocupada, total, calçada e escala ficam de fora.
 * @param {string[]} linhas
 * @returns {{comodos: Array<{nome: string, area: number}>, portas: Array<{largura: number, altura: number, quantidade: number}>,
 *   janelas: Array<{largura: number, altura: number, quantidade: number}>}}
 */
export function levantamentoDoTextoDoPdf(linhas) {
  const comodos = [];
  const portas = new Map();
  const janelas = new Map();
  const lista = (Array.isArray(linhas) ? linhas : []).slice(0, LIMITE_DE_LINHAS).map((l) => String(l).slice(0, 300));
  for (let i = 0; i < lista.length; i += 1) {
    const linha = lista[i];
    const a = linha.match(AREA);
    if (a && comodos.length < 80) {
      const antes = linha.slice(0, a.index).trim();
      let nome = '';
      if (antes) nome = ehNome(antes) ? antes : '';
      else if (!IGNORAR.test(semAcento(linha))) {
        for (let k = i - 1; k >= Math.max(0, i - 4); k -= 1) {
          if (AREA.test(lista[k])) break;
          if (ehNome(lista[k])) { nome = lista[k]; break; }
        }
      }
      const area = Number(a[1].replace(',', '.'));
      if (nome && !IGNORAR.test(semAcento(antes || '')) && area >= 0.5 && area <= 500) comodos.push({ nome: nome.replace(/\s+/g, ' ').trim(), area });
      continue;
    }
    for (const m of linha.matchAll(MEDIDA_DE_ESQUADRIA)) {
      const largura = emMetros(m[1]);
      const altura = emMetros(m[2]);
      if (!largura || !altura || largura < 0.3 || largura > 6 || altura < 0.3 || altura > 5) continue;
      const contexto = `${lista[i - 2] || ''} ${lista[i - 1] || ''} ${linha.slice(0, m.index)}`;
      const ehJanela = /\bJ[A-Z]{0,3}\b/.test(semAcento(contexto).toUpperCase().split(/\s+/).slice(-3).join(' ')) || altura < 1.8;
      const mapa = ehJanela ? janelas : portas;
      const chave = `${largura}x${altura}`;
      const atual = mapa.get(chave) || { largura: Math.round(largura * 100) / 100, altura: Math.round(altura * 100) / 100, quantidade: 0 };
      atual.quantidade += 1;
      mapa.set(chave, atual);
    }
  }
  const ordem = (x, y) => y.quantidade - x.quantidade || y.largura - x.largura || y.altura - x.altura;
  return { comodos, portas: [...portas.values()].sort(ordem), janelas: [...janelas.values()].sort(ordem) };
}

// ───────────────────────── a área construída e os andares escritos ─────────────────────────

const NUMERO_COM_M2 = /(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d{1,5}(?:[.,]\d{1,2})?)\s*m\s*(?:²|2)/i;
const DA_CONSTRUCAO = /(AREA|A\.)\s*(TOTAL\s*)?(DE\s*)?CONSTRU[IÍ]DA|AREA\s+CONSTRU[IÍ]DA\s+TOTAL|AREA\s+TOTAL\s+CONSTRU[IÍ]DA/;
const TOTAL_SEM_TERRENO = /\bAREA\s+TOTAL\b/;
const NAO_E_DA_CASA = /(TERRENO|LOTE|PERME|LIVRE|OCUPA|DESCOBERT|PISCINA|A\s+CONSTRUIR|A\s+DEMOLIR|EXISTENTE|PROJE[CÇ])/;

function numeroDaArea(texto) {
  const m = String(texto).match(NUMERO_COM_M2);
  if (!m) return null;
  const bruto = m[1];
  // "1.234,56" (milhar com ponto) ou "123,45" / "123.45".
  const n = /\.\d{3}(,|$)/.test(bruto) ? Number(bruto.replace(/\./g, '').replace(',', '.')) : Number(bruto.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * A área construída escrita no quadro de áreas da planta: "ÁREA CONSTRUÍDA: 120,50 m²", "ÁREA TOTAL CONSTRUÍDA",
 * "A. CONSTRUÍDA = 98,4m2" ou, sem ela, "ÁREA TOTAL: …m²" (sem terreno, lote, permeável). O número vem na mesma
 * linha ou nas duas de baixo. Fica a maior das áreas construídas (o total, quando o quadro traz térreo e superior).
 * @param {string[]} linhas o texto do PDF (textoDoPdf)
 * @returns {{valor: number, texto: string}|null}
 */
export function areaConstruidaDoTexto(linhas) {
  const lista = (Array.isArray(linhas) ? linhas : []).slice(0, LIMITE_DE_LINHAS).map((l) => String(l).slice(0, 300));
  const achar = (padrao) => {
    let melhor = null;
    for (let i = 0; i < lista.length; i += 1) {
      const t = semAcento(lista[i]).toUpperCase();
      const m = t.match(padrao);
      if (!m) continue;
      if (NAO_E_DA_CASA.test(t)) continue;
      const depois = [lista[i].slice(m.index + m[0].length), lista[i + 1] || '', lista[i + 2] || ''];
      let valor = null;
      for (const d of depois) {
        // A linha de baixo que já é outro rótulo de área não serve.
        if (d !== depois[0] && /AREA|\bA\s*=/.test(semAcento(d).toUpperCase())) break;
        valor = numeroDaArea(d);
        if (valor) break;
      }
      if (valor && valor >= 15 && valor <= 5000 && (!melhor || valor > melhor.valor)) melhor = { valor: Math.round(valor * 100) / 100, texto: lista[i].trim().slice(0, 80) };
    }
    return melhor;
  };
  const escrita = achar(DA_CONSTRUCAO) || achar(TOTAL_SEM_TERRENO);
  if (escrita) return escrita;
  // Sem o quadro: a área do título de cada planta baixa ("PLANTA BAIXA E LOCAÇÃO A=198,83m²", "PAVIMENTO SUPERIOR
  // A=95,30m²"), somada (térreo + superior); por último, a área ocupada do térreo (a casa de um andar).
  const titulos = new Map();
  for (const l of lista) {
    const t = semAcento(l).toUpperCase();
    if (!/PLANTA\s+BAIXA|PAVIMENTO|TERREO|SUPERIOR/.test(t) || /COBERTURA|SITUA|FUNDA|FORRO|TELHADO/.test(t)) continue;
    const a = l.match(AREA);
    const valor = a ? Number(a[1].replace(',', '.')) : null;
    if (valor && valor >= 15 && valor <= 3000) titulos.set(t.replace(/\s+/g, ' ').trim(), valor);
  }
  if (titulos.size) {
    const soma = [...titulos.values()].reduce((x, y) => x + y, 0);
    if (soma <= 5000) return { valor: Math.round(soma * 100) / 100, texto: [...titulos.keys()][0].slice(0, 80) };
  }
  const ocupada = /AREA\s+OCUPADA(?!.*TAXA)/;
  let melhor = null;
  for (let i = 0; i < lista.length; i += 1) {
    const t = semAcento(lista[i]).toUpperCase();
    if (!ocupada.test(t)) continue;
    for (const d of [lista[i].slice(t.search(ocupada) + 12), lista[i + 1] || '', lista[i + 2] || '']) {
      const valor = numeroDaArea(d);
      if (valor) {
        if (valor >= 15 && valor <= 5000) melhor = { valor: Math.round(valor * 100) / 100, texto: lista[i].trim().slice(0, 80) };
        break;
      }
    }
    if (melhor) break;
  }
  return melhor;
}

/**
 * Quantos andares a planta mostra pelos títulos: "PAVIMENTO SUPERIOR", "2º PAVIMENTO", "PLANTA DO 1º ANDAR"… → 2;
 * "3º PAVIMENTO", "TERCEIRO PAVIMENTO" → 3. null quando o texto não diz (a tela começa com 1).
 * @param {string[]} linhas
 * @returns {number|null}
 */
export function andaresDoTexto(linhas) {
  const t = semAcento((Array.isArray(linhas) ? linhas : []).slice(0, LIMITE_DE_LINHAS).join('\n')).toUpperCase();
  if (/\b(3[ºO°]?\s*(PAV|PAVIMENTO)|TERCEIRO\s+PAVIMENTO|2[ºO°]?\s*ANDAR|SEGUNDO\s+ANDAR)\b/.test(t)) return 3;
  if (/\b(PAV(IMENTO|\.)?\s+SUPERIOR|PLANTA\s+(BAIXA\s+)?(DO\s+)?SUPERIOR|2[ºO°]?\s*(PAV|PAVIMENTO)|SEGUNDO\s+PAVIMENTO|1[ºO°]?\s*ANDAR|PRIMEIRO\s+ANDAR)\b/.test(t)) return 2;
  return null;
}

/**
 * A área do terreno (ou do lote) escrita no quadro de áreas: "ÁREA DO TERRENO: 360,00 m²", "ÁREA DO LOTE = 250m2".
 * O número vem na mesma linha ou na de baixo. null quando não há.
 * @param {string[]} linhas o texto do PDF (textoDoPdf)
 * @returns {{valor: number, texto: string}|null}
 */
export function areaDoTerrenoDoTexto(linhas) {
  const lista = (Array.isArray(linhas) ? linhas : []).slice(0, LIMITE_DE_LINHAS).map((l) => String(l).slice(0, 300));
  const padrao = /AREA\s+(TOTAL\s+)?D[OA]\s+(TERRENO|LOTE)/;
  for (let i = 0; i < lista.length; i += 1) {
    const t = semAcento(lista[i]).toUpperCase();
    const m = t.match(padrao);
    if (!m) continue;
    for (const d of [lista[i].slice(m.index + m[0].length), lista[i + 1] || '']) {
      const valor = numeroDaArea(d);
      if (valor) return valor >= 20 && valor <= 100000 ? { valor: Math.round(valor * 100) / 100, texto: lista[i].trim().slice(0, 80) } : null;
    }
  }
  return null;
}
