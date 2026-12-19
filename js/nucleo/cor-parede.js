// Cor da parede pela foto (pedido do dono, 19/12/2026): a pessoa toca na parede da foto, escolhe uma cor e vê a parede
// pintada, com a luz e a sombra da foto. Tudo no aparelho: sem rede, sem IA, sem custo. A tela é js/telas/cor-parede.js.
//
// Puro (sem DOM): recebe e devolve imagens no formato do ImageData ({width, height, data: RGBA de 0 a 255}) e máscaras
// Uint8Array (um byte por pixel: 255 = parede escolhida, 0 = fora). Roda também no Node (os testes usam imagens feitas
// na hora).
//
// 1. Escolher a parede ("balde de tinta"): crescimento de região a partir do toque, em 8 vizinhos, comparando a cor em
//    Lab (com um desfoque leve que tira o grão). A luminosidade pesa pouco na comparação com a cor do toque (a sombra
//    da própria parede entra) e pesa inteira no salto entre vizinhos e no mapa de bordas (a quina, o teto, o rodapé e
//    o móvel param o crescimento). Depois, a beira volta 1 a 3 pixels pela cor sem desfoque (a tinta encosta no
//    móvel sem invadir). Buracos pequenos (grão, reflexo, prego) são fechados; os grandes (quadro, janela) ficam fora.
//    Várias paredes: cada toque soma; com outra cor, a parede pronta fica bloqueada para o toque novo.
// 2. Pintar mantendo luz e sombra: cada pixel da parede recebe a cor escolhida com a luminosidade proporcional à
//    luminosidade original relativa à média da parede (a sombra, o canto e a textura continuam lá). A borda da máscara
//    é suavizada (1 a 2 px).
// 3. A conta é feita numa cópia reduzida da foto (lado maior LADO_DE_TRABALHO): rápida em celular simples.

/** Lado maior da cópia de trabalho, em pixels. */
export const LADO_DE_TRABALHO = 1280;

/** Tolerância (0 a 100): de começo, a do meio; "pegar mais" e "pegar menos" andam de PASSO_DA_TOLERANCIA. */
export const TOLERANCIA_PADRAO = 50;
export const PASSO_DA_TOLERANCIA = 12;

/** A região que passa desta fração da foto quase sempre vazou para o resto da foto: não entra. */
export const FRACAO_MAXIMA = 0.92;

/** Buraco dentro da parede menor que esta fração da foto (e nunca maior que BURACO_MAXIMO px) é fechado. */
export const FRACAO_DO_BURACO = 0.0004;
export const BURACO_MAXIMO = 600;

/** Raio do pincel e da borracha (pixels da cópia de trabalho): de começo e os limites. */
export const RAIO_PADRAO = 18;
export const RAIO_MINIMO = 3;
export const RAIO_MAXIMO = 120;

/** Suavização da borda da máscara, em pixels. */
export const RAIO_DA_BORDA = 1;

/**
 * As cores da paleta: nomes comuns, sem marca de tinta nem código de catálogo de fabricante. O tom é aproximado:
 * a tela avisa para conferir a amostra na loja.
 */
export const CORES = Object.freeze([
  { id: 'branco', nome: 'Branco', hex: '#F6F6F2' },
  { id: 'gelo', nome: 'Gelo', hex: '#EAEDEA' },
  { id: 'areia', nome: 'Areia', hex: '#D8C4A2' },
  { id: 'palha', nome: 'Palha', hex: '#E7D8AE' },
  { id: 'amarelo-claro', nome: 'Amarelo-claro', hex: '#F3E29C' },
  { id: 'pessego', nome: 'Pêssego', hex: '#F1C2A0' },
  { id: 'rosa-claro', nome: 'Rosa-claro', hex: '#F0CBD0' },
  { id: 'terracota', nome: 'Terracota', hex: '#B5603E' },
  { id: 'lilas', nome: 'Lilás', hex: '#C4B0D8' },
  { id: 'azul-claro', nome: 'Azul-claro', hex: '#A8C7E2' },
  { id: 'azul-petroleo', nome: 'Azul-petróleo', hex: '#1F5763' },
  { id: 'verde-agua', nome: 'Verde-água', hex: '#9DD2C4' },
  { id: 'verde-oliva', nome: 'Verde-oliva', hex: '#7B7D4C' },
  { id: 'cinza-claro', nome: 'Cinza-claro', hex: '#C8CACA' },
  { id: 'cinza-escuro', nome: 'Cinza-escuro', hex: '#6C6F72' },
  { id: 'grafite', nome: 'Grafite', hex: '#3D4043' },
].map((c) => Object.freeze(c)));

// ───────────────────────── cor ─────────────────────────

const FORMATO_HEX = /^#?([0-9a-f]{6})$/i;

/** '#a1b2c3' → {r, g, b} (0 a 255), ou null quando não é uma cor de 6 dígitos. */
export function hexParaRgb(hex) {
  const m = FORMATO_HEX.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** {r, g, b} → '#RRGGBB'. */
export function rgbParaHex({ r, g, b }) {
  const p = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${p(r)}${p(g)}${p(b)}`.toUpperCase();
}

// sRGB (0 a 255) → linear (0 a 1), em tabela.
const LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

// linear (0 a 1) → sRGB (0 a 255), em tabela de 4096 degraus.
const DEGRAUS = 4096;
const SRGB = new Uint8ClampedArray(DEGRAUS + 1);
for (let i = 0; i <= DEGRAUS; i++) {
  const c = i / DEGRAUS;
  SRGB[i] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
}

function linearParaByte(v) {
  if (!(v > 0)) return 0;
  if (v >= 1) return 255;
  return SRGB[(v * DEGRAUS + 0.5) | 0];
}

const XN = 0.95047;
const ZN = 1.08883;
const E = 216 / 24389;
const K = 24389 / 27;

function f(t) {
  return t > E ? Math.cbrt(t) : (K * t + 16) / 116;
}

function fInv(t) {
  const t3 = t * t * t;
  return t3 > E ? t3 : (116 * t - 16) / K;
}

// f() em tabela (para o preparo da foto, onde a conta roda 3 vezes por pixel): 0 a 1,1 em 8192 degraus, com interpolação.
const DEGRAUS_F = 8192;
const TOPO_F = 1.1;
const TABELA_F = new Float32Array(DEGRAUS_F + 2);
for (let i = 0; i <= DEGRAUS_F + 1; i++) TABELA_F[i] = f((i / DEGRAUS_F) * TOPO_F);

function fRapida(t) {
  const x = (t / TOPO_F) * DEGRAUS_F;
  if (!(x > 0)) return TABELA_F[0];
  if (x >= DEGRAUS_F) return f(t);
  const i = x | 0;
  return TABELA_F[i] + (TABELA_F[i + 1] - TABELA_F[i]) * (x - i);
}

/** Luminância relativa Y (0 a 1) → L de Lab (0 a 100). */
export function yParaL(y) {
  return 116 * f(y) - 16;
}

/** L de Lab → Y. */
export function lParaY(l) {
  return fInv((l + 16) / 116);
}

/** {r, g, b} (0 a 255) → {l, a, b} (Lab, D65). */
export function rgbParaLab({ r, g, b }) {
  const R = LINEAR[r & 255];
  const G = LINEAR[g & 255];
  const B = LINEAR[b & 255];
  const x = f((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / XN);
  const y = f(0.2126729 * R + 0.7151522 * G + 0.072175 * B);
  const z = f((0.0193339 * R + 0.119192 * G + 0.9503041 * B) / ZN);
  return { l: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
}

/** Lab → {r, g, b} (0 a 255, cortado no que a tela mostra). */
export function labParaRgb({ l, a, b }) {
  const out = { r: 0, g: 0, b: 0 };
  labEmRgb(l, a, b, out);
  return out;
}

function labEmRgb(l, a, b, out) {
  const fy = (l + 16) / 116;
  const X = XN * fInv(fy + a / 500);
  const Y = fInv(fy);
  const Z = ZN * fInv(fy - b / 200);
  out.r = linearParaByte(3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z);
  out.g = linearParaByte(-0.969266 * X + 1.8760108 * Y + 0.041556 * Z);
  out.b = linearParaByte(0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z);
}

/** Luminância relativa (0 a 1) de um pixel RGBA na posição i*4. */
function luminancia(data, i4) {
  return 0.2126729 * LINEAR[data[i4]] + 0.7151522 * LINEAR[data[i4 + 1]] + 0.072175 * LINEAR[data[i4 + 2]];
}

// ───────────────────────── tamanho de trabalho ─────────────────────────

/**
 * O tamanho da cópia de trabalho: o lado maior cabe em `lado` (sem aumentar foto pequena).
 * @returns {{largura: number, altura: number, escala: number}} escala: cópia ÷ original
 */
export function tamanhoDeTrabalho(largura, altura, lado = LADO_DE_TRABALHO) {
  const w = Math.max(0, Math.floor(Number(largura) || 0));
  const h = Math.max(0, Math.floor(Number(altura) || 0));
  if (!w || !h) return { largura: 0, altura: 0, escala: 0 };
  const escala = Math.min(1, lado / Math.max(w, h));
  return { largura: Math.max(1, Math.round(w * escala)), altura: Math.max(1, Math.round(h * escala)), escala };
}

/** A imagem tem o formato do ImageData e algum pixel? */
export function imagemValida(img) {
  return Boolean(img && Number.isInteger(img.width) && Number.isInteger(img.height) && img.width > 0 && img.height > 0
    && img.data && img.data.length >= img.width * img.height * 4);
}

// ───────────────────────── preparo (Lab suavizado) ─────────────────────────

/**
 * Prepara a foto para escolher a parede: Lab de cada pixel, com um desfoque leve (3×3) que tira o grão da foto.
 * Feito uma vez por foto.
 * @param {{width: number, height: number, data: Uint8ClampedArray}} img
 * @returns {{largura: number, altura: number, L: Float32Array, A: Float32Array, B: Float32Array, borda: Float32Array}|null}
 *   borda: o quanto a cor muda em volta de cada pixel (o maior salto, ao quadrado, entre os dois vizinhos opostos)
 */
export function prepararFoto(img) {
  if (!imagemValida(img)) return null;
  const w = img.width;
  const h = img.height;
  const n = w * h;
  const d = img.data;
  const L = new Float32Array(n);
  const A = new Float32Array(n);
  const B = new Float32Array(n);
  // Lab de cada pixel (conta direta: mais rápida que guardar as cores já vistas).
  for (let p = 0, i4 = 0; p < n; p++, i4 += 4) {
    const R = LINEAR[d[i4]];
    const G = LINEAR[d[i4 + 1]];
    const Bl = LINEAR[d[i4 + 2]];
    const fx = fRapida((0.4124564 * R + 0.3575761 * G + 0.1804375 * Bl) / XN);
    const fy = fRapida(0.2126729 * R + 0.7151522 * G + 0.072175 * Bl);
    const fz = fRapida((0.0193339 * R + 0.119192 * G + 0.9503041 * Bl) / ZN);
    L[p] = 116 * fy - 16;
    A[p] = 500 * (fx - fy);
    B[p] = 200 * (fy - fz);
  }
  desfocar(L, w, h, 1);
  desfocar(A, w, h, 1);
  desfocar(B, w, h, 1);
  // rgba: a foto sem desfoque (só a referência, sem cópia), para acertar a beira da parede depois do crescimento.
  return { largura: w, altura: h, L, A, B, borda: mapaDeBordas(L, A, B, w, h), rgba: d };
}

/**
 * Para cada pixel, o maior salto de cor (Lab, ao quadrado) entre os dois vizinhos opostos, nas 4 direções. O desfoque
 * espalha a quina por 3 pixels; olhando de um lado ao outro do pixel ela aparece inteira. A sombra suave quase não
 * muda nada de um pixel ao outro.
 */
function mapaDeBordas(L, A, B, w, h) {
  const borda = new Float32Array(w * h);
  const salto = (a, b) => {
    const dl = L[a] - L[b]; const da = A[a] - A[b]; const db = B[a] - B[b];
    return dl * dl + da * da + db * db;
  };
  for (let y = 0; y < h; y++) {
    const cima = y > 0 ? -w : 0;
    const baixo = y < h - 1 ? w : 0;
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const esq = x > 0 ? -1 : 0;
      const dir = x < w - 1 ? 1 : 0;
      let m = salto(p + esq, p + dir);
      let v = salto(p + cima, p + baixo);
      if (v > m) m = v;
      v = salto(p + cima + esq, p + baixo + dir);
      if (v > m) m = v;
      v = salto(p + cima + dir, p + baixo + esq);
      if (v > m) m = v;
      borda[p] = m;
    }
  }
  return borda;
}

/** Desfoque de caixa separável, no lugar (raio r). Funciona em Float32Array ou Uint8Array. */
function desfocar(v, w, h, r) {
  if (r < 1 || w < 1 || h < 1) return v;
  if (r === 1 && w >= 2 && h >= 2) return desfocar3(v, w, h);
  const tmp = new Float32Array(Math.max(w, h));
  const lado = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const base = y * w;
    let soma = 0;
    for (let k = -r; k <= r; k++) soma += v[base + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[x] = soma / lado;
      soma += v[base + Math.min(w - 1, x + r + 1)] - v[base + Math.max(0, x - r)];
    }
    for (let x = 0; x < w; x++) v[base + x] = tmp[x];
  }
  for (let x = 0; x < w; x++) {
    let soma = 0;
    for (let k = -r; k <= r; k++) soma += v[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      tmp[y] = soma / lado;
      soma += v[Math.min(h - 1, y + r + 1) * w + x] - v[Math.max(0, y - r) * w + x];
    }
    for (let y = 0; y < h; y++) v[y * w + x] = tmp[y];
  }
  return v;
}

/** O desfoque de raio 1 (3×3), o mais usado, sem as contas de borda no meio da foto. */
function desfocar3(v, w, h) {
  const tmp = new Float32Array(w * h);
  const terco = 1 / 3;
  for (let y = 0; y < h; y++) {
    const b = y * w;
    tmp[b] = (2 * v[b] + v[b + 1]) * terco;
    for (let x = 1; x < w - 1; x++) tmp[b + x] = (v[b + x - 1] + v[b + x] + v[b + x + 1]) * terco;
    tmp[b + w - 1] = (v[b + w - 2] + 2 * v[b + w - 1]) * terco;
  }
  for (let x = 0; x < w; x++) v[x] = (2 * tmp[x] + tmp[x + w]) * terco;
  for (let y = 1; y < h - 1; y++) {
    const b = y * w;
    for (let x = 0; x < w; x++) v[b + x] = (tmp[b + x - w] + tmp[b + x] + tmp[b + x + w]) * terco;
  }
  const u = (h - 1) * w;
  for (let x = 0; x < w; x++) v[u + x] = (tmp[u + x - w] + 2 * tmp[u + x]) * terco;
  return v;
}

// ───────────────────────── escolher a parede ─────────────────────────

/** Os limites de cor de uma tolerância (0 a 100). */
export function limitesDaTolerancia(tolerancia = TOLERANCIA_PADRAO) {
  const t = Math.max(0, Math.min(100, Number.isFinite(Number(tolerancia)) ? Number(tolerancia) : TOLERANCIA_PADRAO));
  return {
    // Distância até a cor do toque: a luz pesa PESO_DA_LUZ (a sombra da parede entra).
    cor: 5 + t * 0.22,
    // Diferença de luz até a cor do toque (a parede não vira o teto escuro nem a janela estourada).
    luz: 22 + t * 0.6,
    // Salto de cor até o vizinho e em volta do pixel (mapa de bordas), com a luz inteira: a quina, o teto e o móvel
    // param o crescimento; a sombra suave passa.
    vizinho: 1.4 + t * 0.05,
  };
}

const PESO_DA_LUZ = 0.25;

/** Quantos pixels da máscara estão marcados. */
export function contar(mascara) {
  if (!mascara) return 0;
  let n = 0;
  for (let i = 0; i < mascara.length; i++) if (mascara[i]) n++;
  return n;
}

/**
 * Escolhe a parede a partir do toque (x, y em pixels da cópia de trabalho). Com `mascara`, soma à máscara que já
 * existe (várias paredes); a máscara de entrada não muda.
 * @param {ReturnType<typeof prepararFoto>} foto
 * @param {number} x
 * @param {number} y
 * @param {{tolerancia?: number, mascara?: Uint8Array|null, bloqueio?: Uint8Array|null, fracaoMaxima?: number}} [o]
 *   bloqueio: pixels onde a região não entra (as paredes que já têm outra cor)
 * @returns {{ok: boolean, motivo?: 'vazia'|'fora'|'grande-demais'|'outra-cor', mascara: Uint8Array|null, novos: number,
 *   total: number}}
 *   novos: pixels que entraram agora; total: pixels da máscara devolvida. Quando não dá (motivo), a máscara volta como
 *   veio (cópia) ou null.
 */
export function escolherParede(foto, x, y, o = {}) {
  const anterior = o.mascara || null;
  if (!foto || !foto.largura || !foto.altura) return { ok: false, motivo: 'vazia', mascara: null, novos: 0, total: 0 };
  const w = foto.largura;
  const h = foto.altura;
  const n = w * h;
  const copia = () => (anterior && anterior.length === n ? anterior.slice() : new Uint8Array(n));
  const sx = Math.floor(Number(x));
  const sy = Math.floor(Number(y));
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx < 0 || sy < 0 || sx >= w || sy >= h) {
    const m = copia();
    return { ok: false, motivo: 'fora', mascara: m, novos: 0, total: contar(m) };
  }
  const bloqueio = o.bloqueio && o.bloqueio.length === n ? o.bloqueio : null;
  if (bloqueio && bloqueio[sy * w + sx]) {
    const m = copia();
    return { ok: false, motivo: 'outra-cor', mascara: m, novos: 0, total: contar(m) };
  }
  const lim = limitesDaTolerancia(o.tolerancia);
  const { L, A, B, borda } = foto;
  // A cor do toque: a média de um quadrado de 5×5 em volta (o dedo não acerta um pixel só).
  let sl = 0; let sa = 0; let sb = 0; let c = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const xx = sx + dx;
      const yy = sy + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const p = yy * w + xx;
      sl += L[p]; sa += A[p]; sb += B[p]; c++;
    }
  }
  const l0 = sl / c;
  const a0 = sa / c;
  const b0 = sb / c;
  const cor2 = lim.cor * lim.cor;
  const viz2 = lim.vizinho * lim.vizinho;
  const luzMax = lim.luz;
  const peso2 = PESO_DA_LUZ * PESO_DA_LUZ;

  const regiao = new Uint8Array(n);
  const pilha = new Int32Array(n);
  let topo = 0;
  const semente = sy * w + sx;
  regiao[semente] = 1;
  pilha[topo++] = semente;
  let quantos = 1;
  let x0 = sx; let x1 = sx; let y0 = sy; let y1 = sy;
  const DX = [-1, 0, 1, -1, 1, -1, 0, 1];
  const DY = [-1, -1, -1, 0, 0, 1, 1, 1];
  while (topo > 0) {
    const p = pilha[--topo];
    const px = p % w;
    const py = (p - px) / w;
    const lp = L[p]; const ap = A[p]; const bp = B[p];
    for (let k = 0; k < 8; k++) {
      const qx = px + DX[k];
      const qy = py + DY[k];
      if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
      const q = qy * w + qx;
      if (regiao[q] || (bloqueio && bloqueio[q])) continue;
      const lq = L[q]; const aq = A[q]; const bq = B[q];
      let dl = lq - lp; let da = aq - ap; let db = bq - bp;
      if (dl * dl + da * da + db * db > viz2) continue;
      // O pixel está numa quina (a que o desfoque amaciou)?
      if (borda && borda[q] > viz2) continue;
      dl = lq - l0; da = aq - a0; db = bq - b0;
      if (dl > luzMax || dl < -luzMax) continue;
      if (peso2 * dl * dl + da * da + db * db > cor2) continue;
      regiao[q] = 1;
      pilha[topo++] = q;
      quantos++;
      if (qx < x0) x0 = qx; else if (qx > x1) x1 = qx;
      if (qy < y0) y0 = qy; else if (qy > y1) y1 = qy;
    }
  }
  // A beira: o mapa de bordas deixa de fora 1 ou 2 pixels de parede junto da quina e do móvel. Entram os pixels
  // vizinhos da região cuja cor de verdade (sem desfoque) é a da parede ao lado; os do móvel e do teto ficam fora.
  if (foto.rgba) {
    const caixa = { x0, x1, y0, y1 };
    quantos += acertarBeira(foto, regiao, bloqueio, lim.vizinho * 2.2, caixa);
    ({ x0, x1, y0, y1 } = caixa);
  }
  quantos += fecharBuracos(regiao, w, h, { x0, x1, y0, y1 });
  const fracaoMaxima = Number.isFinite(o.fracaoMaxima) ? o.fracaoMaxima : FRACAO_MAXIMA;
  if (quantos > fracaoMaxima * n) {
    const m = copia();
    return { ok: false, motivo: 'grande-demais', mascara: m, novos: 0, total: contar(m) };
  }
  const m = copia();
  let novos = 0;
  for (let p = 0; p < n; p++) {
    if (regiao[p] && !m[p]) {
      m[p] = 255;
      novos++;
    }
  }
  return { ok: true, mascara: m, novos, total: contar(m) };
}

const VOLTAS_DA_BEIRA = 3;

/** Cresce a região, no lugar, até VOLTAS_DA_BEIRA pixels pela beira (veja escolherParede). Devolve quantos entraram. */
function acertarBeira(foto, regiao, bloqueio, limite, caixa) {
  const { largura: w, altura: h, L, A, B, rgba } = foto;
  const lim2 = limite * limite;
  const lab = { l: 0, a: 0, b: 0 };
  let entraram = 0;
  let beira = [];
  // A primeira beira: pixels de fora com algum vizinho dentro (só dentro da caixa da região, com 1 de folga).
  for (let y = Math.max(0, caixa.y0 - 1); y <= Math.min(h - 1, caixa.y1 + 1); y++) {
    for (let x = Math.max(0, caixa.x0 - 1); x <= Math.min(w - 1, caixa.x1 + 1); x++) {
      const p = y * w + x;
      if (regiao[p] !== 1) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (!regiao[q] && !(bloqueio && bloqueio[q])) { regiao[q] = 2; beira.push(q, p); }
        }
      }
    }
  }
  for (let volta = 0; volta < VOLTAS_DA_BEIRA && beira.length; volta++) {
    const proxima = [];
    for (let i = 0; i < beira.length; i += 2) {
      const q = beira[i];
      if (regiao[q] !== 2) continue;
      const p = beira[i + 1];
      const i4 = q * 4;
      const c = rgbParaLab({ r: rgba[i4], g: rgba[i4 + 1], b: rgba[i4 + 2] });
      lab.l = c.l - L[p]; lab.a = c.a - A[p]; lab.b = c.b - B[p];
      if (lab.l * lab.l + lab.a * lab.a + lab.b * lab.b > lim2) {
        regiao[q] = 3; // olhado e recusado
        continue;
      }
      regiao[q] = 1;
      entraram++;
      const qx = q % w; const qy = (q - qx) / w;
      if (qx < caixa.x0) caixa.x0 = qx; else if (qx > caixa.x1) caixa.x1 = qx;
      if (qy < caixa.y0) caixa.y0 = qy; else if (qy > caixa.y1) caixa.y1 = qy;
      if (volta + 1 < VOLTAS_DA_BEIRA) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = qx + dx; const yy = qy + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const r = yy * w + xx;
            if (!regiao[r] && !(bloqueio && bloqueio[r])) { regiao[r] = 2; proxima.push(r, p); }
          }
        }
      }
    }
    beira = proxima;
  }
  // Limpa as marcas de "olhado".
  for (let y = Math.max(0, caixa.y0 - VOLTAS_DA_BEIRA - 1); y <= Math.min(h - 1, caixa.y1 + VOLTAS_DA_BEIRA + 1); y++) {
    for (let x = Math.max(0, caixa.x0 - VOLTAS_DA_BEIRA - 1); x <= Math.min(w - 1, caixa.x1 + VOLTAS_DA_BEIRA + 1); x++) {
      const p = y * w + x;
      if (regiao[p] > 1) regiao[p] = 0;
    }
  }
  return entraram;
}

/**
 * Fecha, no lugar, os buracos pequenos da região (grão, reflexo, prego): partes de fora da região, dentro do retângulo
 * dela, que não chegam à borda do retângulo e são menores que o limite. Devolve quantos pixels entraram.
 */
function fecharBuracos(regiao, w, h, caixa) {
  const { x0, x1, y0, y1 } = caixa;
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  if (cw < 3 || ch < 3) return 0;
  const limite = Math.min(BURACO_MAXIMO, Math.max(48, Math.round(FRACAO_DO_BURACO * w * h)));
  const visto = new Uint8Array(cw * ch);
  const fila = new Int32Array(cw * ch);
  let entraram = 0;
  for (let yy = 0; yy < ch; yy++) {
    for (let xx = 0; xx < cw; xx++) {
      const li = yy * cw + xx;
      if (visto[li] || regiao[(yy + y0) * w + xx + x0]) continue;
      // Uma parte de fora: anda por ela (4 vizinhos) e vê o tamanho e se toca a borda do retângulo.
      let ini = 0; let fim = 0;
      fila[fim++] = li;
      visto[li] = 1;
      let borda = false;
      while (ini < fim) {
        const a = fila[ini++];
        const ax = a % cw;
        const ay = (a - ax) / cw;
        if (ax === 0 || ay === 0 || ax === cw - 1 || ay === ch - 1) borda = true;
        if (ax > 0) { const b = a - 1; if (!visto[b] && !regiao[(ay + y0) * w + ax - 1 + x0]) { visto[b] = 1; fila[fim++] = b; } }
        if (ax < cw - 1) { const b = a + 1; if (!visto[b] && !regiao[(ay + y0) * w + ax + 1 + x0]) { visto[b] = 1; fila[fim++] = b; } }
        if (ay > 0) { const b = a - cw; if (!visto[b] && !regiao[(ay - 1 + y0) * w + ax + x0]) { visto[b] = 1; fila[fim++] = b; } }
        if (ay < ch - 1) { const b = a + cw; if (!visto[b] && !regiao[(ay + 1 + y0) * w + ax + x0]) { visto[b] = 1; fila[fim++] = b; } }
      }
      if (!borda && fim <= limite) {
        for (let i = 0; i < fim; i++) {
          const a = fila[i];
          const ax = a % cw;
          const ay = (a - ax) / cw;
          regiao[(ay + y0) * w + ax + x0] = 1;
        }
        entraram += fim;
      }
    }
  }
  return entraram;
}

// ───────────────────────── pincel e borracha ─────────────────────────

/**
 * Passa o pincel (valor 255) ou a borracha (valor 0) na máscara, no lugar, por um traço de pontos {x, y} (pixels da
 * cópia de trabalho) com o raio dado. Devolve quantos pixels mudaram.
 * @param {Uint8Array} mascara
 * @param {number} largura
 * @param {number} altura
 * @param {{x: number, y: number}[]} pontos
 * @param {number} raio
 * @param {0|255} valor
 */
export function passarPincel(mascara, largura, altura, pontos, raio, valor) {
  if (!mascara || !largura || !altura || mascara.length !== largura * altura || !Array.isArray(pontos) || !pontos.length) return 0;
  const r = Math.max(RAIO_MINIMO, Math.min(RAIO_MAXIMO, Number(raio) || RAIO_PADRAO));
  const v = valor ? 255 : 0;
  const validos = pontos.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!validos.length) return 0;
  let mudou = 0;
  const carimbo = (cx, cy) => {
    const xa = Math.max(0, Math.floor(cx - r));
    const xb = Math.min(largura - 1, Math.ceil(cx + r));
    const ya = Math.max(0, Math.floor(cy - r));
    const yb = Math.min(altura - 1, Math.ceil(cy + r));
    const r2 = r * r;
    for (let y = ya; y <= yb; y++) {
      const dy = y + 0.5 - cy;
      for (let x = xa; x <= xb; x++) {
        const dx = x + 0.5 - cx;
        if (dx * dx + dy * dy > r2) continue;
        const p = y * largura + x;
        if (mascara[p] !== v) {
          mascara[p] = v;
          mudou++;
        }
      }
    }
  };
  carimbo(validos[0].x, validos[0].y);
  const passo = Math.max(1, r / 3);
  for (let i = 1; i < validos.length; i++) {
    const a = validos[i - 1];
    const b = validos[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const vezes = Math.ceil(dist / passo);
    for (let k = 1; k <= vezes; k++) carimbo(a.x + ((b.x - a.x) * k) / vezes, a.y + ((b.y - a.y) * k) / vezes);
  }
  return mudou;
}

// ───────────────────────── pintar ─────────────────────────

/** A máscara com a borda suavizada (alfa de 0 a 255), para a cor entrar sem degrau na quina. */
export function suavizarBorda(mascara, largura, altura, raio = RAIO_DA_BORDA) {
  const n = largura * altura;
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = mascara[i] ? 255 : 0;
  desfocar(v, largura, altura, Math.max(0, Math.min(3, Math.round(raio))));
  const alfa = new Uint8Array(n);
  for (let i = 0; i < n; i++) alfa[i] = v[i] + 0.5;
  return alfa;
}

/** Curva que segura o claro demais sem trocar a ordem: até o joelho é igual; depois chega perto de 1 sem passar. */
function segurarClaro(y) {
  const joelho = 0.82;
  if (y <= joelho) return y;
  return 1 - (1 - joelho) * Math.exp(-(y - joelho) / (1 - joelho));
}

/**
 * Pinta a parede da máscara com a cor, mantendo a luz e a sombra da foto.
 * @param {{width: number, height: number, data: Uint8ClampedArray}} original a foto (cópia de trabalho)
 * @param {Uint8Array} mascara 255 = parede
 * @param {{r: number, g: number, b: number}|string} cor
 * @param {{saida?: {data: Uint8ClampedArray}, alfa?: Uint8Array, raioDaBorda?: number}} [o]
 *   saida: onde escrever (de começo, uma cópia da foto; serve para juntar várias paredes de cores diferentes)
 * @returns {{width: number, height: number, data: Uint8ClampedArray}|null}
 */
export function pintar(original, mascara, cor, o = {}) {
  if (!imagemValida(original)) return null;
  const w = original.width;
  const h = original.height;
  const n = w * h;
  const src = original.data;
  const saida = o.saida && o.saida.data && o.saida.data.length >= n * 4
    ? o.saida
    : { width: w, height: h, data: new Uint8ClampedArray(src.subarray(0, n * 4)) };
  const rgb = typeof cor === 'string' ? hexParaRgb(cor) : cor;
  if (!rgb || !mascara || mascara.length !== n) return saida;
  // A luz média da parede (só os pixels de dentro).
  let soma = 0;
  let quantos = 0;
  for (let p = 0, i4 = 0; p < n; p++, i4 += 4) {
    if (mascara[p]) {
      soma += luminancia(src, i4);
      quantos++;
    }
  }
  if (!quantos) return saida;
  const media = Math.max(1e-4, soma / quantos);
  const alvo = rgbParaLab(rgb);
  const yAlvo = lParaY(alvo.l);
  const alfa = o.alfa && o.alfa.length === n ? o.alfa : suavizarBorda(mascara, w, h, o.raioDaBorda ?? RAIO_DA_BORDA);
  const dst = saida.data;
  const px = { r: 0, g: 0, b: 0 };
  // Memória por luz (a parede tem poucas luzes diferentes depois de arredondar).
  const porLuz = new Map();
  for (let p = 0, i4 = 0; p < n; p++, i4 += 4) {
    const al = alfa[p];
    if (!al) continue;
    const y = luminancia(src, i4);
    const chave = Math.round(y * 16384);
    let pronta = porLuz.get(chave);
    if (pronta === undefined) {
      const yNovo = segurarClaro((yAlvo * y) / media);
      const lNovo = yParaL(yNovo);
      // Na sombra, a cor perde um pouco do colorido (como a tinta de verdade); no claro, não ganha demais.
      const s = alvo.l > 1 ? Math.max(0, Math.min(1.1, lNovo / alvo.l)) : 1;
      labEmRgb(lNovo, alvo.a * s, alvo.b * s, px);
      pronta = (px.r << 16) | (px.g << 8) | px.b;
      porLuz.set(chave, pronta);
    }
    const r = (pronta >> 16) & 255;
    const g = (pronta >> 8) & 255;
    const b = pronta & 255;
    if (al === 255) {
      dst[i4] = r; dst[i4 + 1] = g; dst[i4 + 2] = b;
    } else {
      const k = al / 255;
      dst[i4] = dst[i4] + (r - dst[i4]) * k;
      dst[i4 + 1] = dst[i4 + 1] + (g - dst[i4 + 1]) * k;
      dst[i4 + 2] = dst[i4 + 2] + (b - dst[i4 + 2]) * k;
    }
  }
  return saida;
}

// ───────────────────────── o trabalho (toques, traços, desfazer) ─────────────────────────

/**
 * Refaz a máscara de uma parede pelos passos guardados, na ordem: toque ({tipo: 'toque', x, y}) e traço
 * ({tipo: 'pincel'|'borracha', pontos, raio}). `bloqueio`: as paredes que já têm outra cor (o toque não entra nelas). Assim "pegar mais" e "pegar menos" refazem os toques com a tolerância
 * nova sem perder o que foi feito com o dedo, e "desfazer" é tirar o último passo.
 * @returns {{mascara: Uint8Array, falhas: {passo: number, motivo: string}[]}}
 */
export function refazerMascara(foto, passos, tolerancia = TOLERANCIA_PADRAO, bloqueio = null) {
  const w = foto ? foto.largura : 0;
  const h = foto ? foto.altura : 0;
  let mascara = new Uint8Array(w * h);
  const falhas = [];
  (Array.isArray(passos) ? passos : []).forEach((passo, i) => {
    if (!passo) return;
    if (passo.tipo === 'toque') {
      const r = escolherParede(foto, passo.x, passo.y, { tolerancia, mascara, bloqueio });
      if (r.ok) mascara = r.mascara;
      else falhas.push({ passo: i, motivo: r.motivo });
    } else if (passo.tipo === 'pincel' || passo.tipo === 'borracha') {
      passarPincel(mascara, w, h, passo.pontos, passo.raio, passo.tipo === 'pincel' ? 255 : 0);
    }
  });
  return { mascara, falhas };
}

/** Texto curto para quando o toque não pegou a parede. */
export function textoDoMotivo(motivo) {
  if (motivo === 'grande-demais') return 'Pegou a foto quase toda. Toque em "Pegar menos" e toque na parede de novo.';
  if (motivo === 'outra-cor') return 'Esta parede já tem outra cor. Toque em "Desfazer" para mudar a cor dela.';
  if (motivo === 'fora') return 'Toque dentro da foto, em cima da parede.';
  if (motivo === 'vazia') return 'A foto não abriu. Escolha outra.';
  return 'Não deu para pegar a parede. Tente tocar em outro ponto.';
}
