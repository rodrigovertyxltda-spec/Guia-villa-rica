// Comunidade: as contas da imagem sem canvas (desenho, seções 3.5, 5.4 e 5.8). Redesenhar no tamanho certo, o
// mosaico do borrar, o recorte, o quadrado de borrar para quem não usa o dedo e a leitura de largura e altura pelo
// cabeçalho do arquivo (no servidor, antes de aceitar a foto).
// Puro: sem tela, sem canvas, sem rede, sem relógio. Roda no Node e no navegador.

/** Lado dos blocos do mosaico (borrar), em pixels da imagem. */
export const LADO_DO_MOSAICO = 16;
/** Quanto cada toque em "Maior", "Menor" ou numa seta mexe no quadrado de borrar: 5% da imagem. */
export const PASSO_DO_QUADRADO = 0.05;
/** O quadrado de borrar nasce com 30% do lado menor da imagem e nunca fica menor que 16 px. */
export const QUADRADO_INICIAL = 0.3;
export const QUADRADO_MINIMO = 16;

/** Os 9 lugares do quadrado (a tela diz "O quadrado está {lugar}." com `editor.lugar.<chave>`). */
export const LUGARES_DO_QUADRADO = Object.freeze([
  'alto-esquerda', 'alto-meio', 'alto-direita',
  'meio-esquerda', 'meio', 'meio-direita',
  'baixo-esquerda', 'baixo-meio', 'baixo-direita',
]);

const inteiroPositivo = (n) => Number.isFinite(n) && n > 0;

/**
 * A medida nova para caber em `maximo` no lado maior, sem aumentar a foto pequena e sem mudar a proporção.
 * @returns {{ largura: number, altura: number } | null}
 */
export function medidaNova(largura, altura, maximo) {
  if (!inteiroPositivo(largura) || !inteiroPositivo(altura) || !inteiroPositivo(maximo)) return null;
  const escala = Math.min(1, maximo / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

/** O retângulo dentro da imagem (cortado nas bordas, em pixels inteiros). Fora da imagem: null. */
function dentro(ret, limites) {
  if (!ret || ![ret.x, ret.y, ret.largura, ret.altura].every(Number.isFinite)) return null;
  let x0 = Math.floor(Math.min(ret.x, ret.x + ret.largura));
  let y0 = Math.floor(Math.min(ret.y, ret.y + ret.altura));
  let x1 = Math.ceil(Math.max(ret.x, ret.x + ret.largura));
  let y1 = Math.ceil(Math.max(ret.y, ret.y + ret.altura));
  if (limites) {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(limites.largura, x1);
    y1 = Math.min(limites.altura, y1);
  }
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}

/**
 * Os blocos do mosaico que cobrem um retângulo: grade presa ao canto da imagem (o mesmo lugar dá sempre os mesmos
 * blocos), cortada nas bordas. Cada bloco vira uma cor só (a média), e isso não se desfaz depois de salvar.
 * @param {{ x: number, y: number, largura: number, altura: number }} retangulo
 * @param {number} [lado] LADO_DO_MOSAICO
 * @param {{ largura: number, altura: number }} [limites] o tamanho da imagem
 * @returns {{ x: number, y: number, largura: number, altura: number }[]}
 */
export function blocosDoMosaico(retangulo, lado = LADO_DO_MOSAICO, limites = null) {
  const r = dentro(retangulo, limites);
  if (!r || !inteiroPositivo(lado)) return [];
  const blocos = [];
  for (let y = Math.floor(r.y0 / lado) * lado; y < r.y1; y += lado) {
    for (let x = Math.floor(r.x0 / lado) * lado; x < r.x1; x += lado) {
      const bx = Math.max(x, limites ? 0 : x);
      const by = Math.max(y, limites ? 0 : y);
      const fx = limites ? Math.min(x + lado, limites.largura) : x + lado;
      const fy = limites ? Math.min(y + lado, limites.altura) : y + lado;
      if (fx > bx && fy > by) blocos.push({ x: bx, y: by, largura: fx - bx, altura: fy - by });
    }
  }
  return blocos;
}

/**
 * O maior recorte no meio da imagem com a proporção pedida: `livre` (a imagem inteira), `quadrado` (1:1), `emPe`
 * (4:5) ou um número (largura ÷ altura).
 * @returns {{ x: number, y: number, largura: number, altura: number } | null}
 */
export function recorte(proporcao, largura, altura) {
  if (!inteiroPositivo(largura) || !inteiroPositivo(altura)) return null;
  if (proporcao === 'livre' || proporcao === undefined || proporcao === null) return { x: 0, y: 0, largura, altura };
  const p = proporcao === 'quadrado' ? 1 : proporcao === 'emPe' ? 4 / 5 : Number(proporcao);
  if (!inteiroPositivo(p)) return null;
  let l = largura;
  let a = Math.round(largura / p);
  if (a > altura) {
    a = altura;
    l = Math.round(altura * p);
  }
  l = Math.min(l, largura);
  a = Math.min(a, altura);
  return { x: Math.floor((largura - l) / 2), y: Math.floor((altura - a) / 2), largura: l, altura: a };
}

const byte = (b, i) => (i >= 0 && i < b.length ? b[i] : -1);
const u16be = (b, i) => byte(b, i) * 256 + byte(b, i + 1);
const u16le = (b, i) => byte(b, i) + byte(b, i + 1) * 256;
const u24le = (b, i) => byte(b, i) + byte(b, i + 1) * 256 + byte(b, i + 2) * 65536;
const u32be = (b, i) => ((byte(b, i) * 256 + byte(b, i + 1)) * 256 + byte(b, i + 2)) * 256 + byte(b, i + 3);

/**
 * Largura e altura de um JPEG pelo cabeçalho (marcador SOF), sem abrir a imagem. Arquivo que não é JPEG ou está
 * quebrado: null.
 * @param {Uint8Array | number[]} bytes
 */
export function tamanhoDoJpeg(bytes) {
  const b = bytes ?? [];
  if (byte(b, 0) !== 0xff || byte(b, 1) !== 0xd8) return null;
  let i = 2;
  while (i + 3 < b.length) {
    if (byte(b, i) !== 0xff) return null;
    let marca = byte(b, i + 1);
    while (marca === 0xff) {
      i += 1;
      marca = byte(b, i + 1);
    }
    if (marca === 0xd8 || (marca >= 0xd0 && marca <= 0xd7) || marca === 0x01) {
      i += 2;
      continue;
    }
    if (marca === 0xd9 || marca === 0xda) return null;
    const tamanhoDoBloco = u16be(b, i + 2);
    if (tamanhoDoBloco < 2) return null;
    const ehSof = marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc;
    if (ehSof) {
      const altura = u16be(b, i + 5);
      const largura = u16be(b, i + 7);
      return largura > 0 && altura > 0 ? { largura, altura } : null;
    }
    i += 2 + tamanhoDoBloco;
  }
  return null;
}

/**
 * Tipo, largura e altura de uma imagem pelos primeiros bytes (JPEG, PNG ou WebP). Outra coisa: null.
 * @returns {{ tipo: 'image/jpeg' | 'image/png' | 'image/webp', largura: number, altura: number } | null}
 */
export function tamanhoDaImagem(bytes) {
  const b = bytes ?? [];
  if (byte(b, 0) === 0xff && byte(b, 1) === 0xd8) {
    const t = tamanhoDoJpeg(b);
    return t ? { tipo: 'image/jpeg', ...t } : null;
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((v, k) => byte(b, k) === v)) {
    if (String.fromCharCode(byte(b, 12), byte(b, 13), byte(b, 14), byte(b, 15)) !== 'IHDR') return null;
    const largura = u32be(b, 16);
    const altura = u32be(b, 20);
    return largura > 0 && altura > 0 ? { tipo: 'image/png', largura, altura } : null;
  }
  const riff = String.fromCharCode(byte(b, 0), byte(b, 1), byte(b, 2), byte(b, 3));
  const webp = String.fromCharCode(byte(b, 8), byte(b, 9), byte(b, 10), byte(b, 11));
  if (riff === 'RIFF' && webp === 'WEBP') {
    const bloco = String.fromCharCode(byte(b, 12), byte(b, 13), byte(b, 14), byte(b, 15));
    let largura = 0;
    let altura = 0;
    if (bloco === 'VP8X') {
      largura = u24le(b, 24) + 1;
      altura = u24le(b, 27) + 1;
    } else if (bloco === 'VP8 ') {
      largura = u16le(b, 26) & 0x3fff;
      altura = u16le(b, 28) & 0x3fff;
    } else if (bloco === 'VP8L') {
      const b0 = byte(b, 21);
      const b1 = byte(b, 22);
      const b2 = byte(b, 23);
      const b3 = byte(b, 24);
      if (byte(b, 20) !== 0x2f || b3 < 0) return null;
      largura = 1 + (((b1 & 0x3f) << 8) | b0);
      altura = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    } else return null;
    return largura > 0 && altura > 0 ? { tipo: 'image/webp', largura, altura } : null;
  }
  return null;
}

// ───────────────────────── o quadrado de borrar (sem dedo / leitor de tela) ─────────────────────────

const prender = (v, min, max) => Math.min(Math.max(v, min), max);

function ajustar(q, imagem) {
  const lado = Math.round(prender(q.lado, Math.min(QUADRADO_MINIMO, imagem.largura, imagem.altura), Math.min(imagem.largura, imagem.altura)));
  return {
    x: Math.round(prender(q.x, 0, imagem.largura - lado)),
    y: Math.round(prender(q.y, 0, imagem.altura - lado)),
    lado,
  };
}

/** "Pôr um quadrado de borrar": um quadrado no meio da imagem, com 30% do lado menor. */
export function quadradoNoMeio(largura, altura) {
  if (!inteiroPositivo(largura) || !inteiroPositivo(altura)) return null;
  const lado = Math.max(Math.min(QUADRADO_MINIMO, largura, altura), Math.round(Math.min(largura, altura) * QUADRADO_INICIAL));
  return ajustar({ x: (largura - lado) / 2, y: (altura - lado) / 2, lado }, { largura, altura });
}

/** Uma seta: mexe o quadrado 5% da imagem para `cima`, `baixo`, `esquerda` ou `direita`, sem sair da imagem. */
export function moverQuadrado(quadrado, direcao, imagem) {
  if (!quadrado || !imagem) return null;
  const dx = Math.round(imagem.largura * PASSO_DO_QUADRADO);
  const dy = Math.round(imagem.altura * PASSO_DO_QUADRADO);
  const passo = { cima: [0, -dy], baixo: [0, dy], esquerda: [-dx, 0], direita: [dx, 0] }[direcao];
  if (!passo) return ajustar(quadrado, imagem);
  return ajustar({ x: quadrado.x + passo[0], y: quadrado.y + passo[1], lado: quadrado.lado }, imagem);
}

/** "Maior" (+1) ou "Menor" (-1): muda o lado em 5% do lado menor da imagem, sem sair do lugar (mesmo centro). */
export function crescerQuadrado(quadrado, sinal, imagem) {
  if (!quadrado || !imagem) return null;
  const passo = Math.max(1, Math.round(Math.min(imagem.largura, imagem.altura) * PASSO_DO_QUADRADO)) * (sinal < 0 ? -1 : 1);
  const centroX = quadrado.x + quadrado.lado / 2;
  const centroY = quadrado.y + quadrado.lado / 2;
  const lado = quadrado.lado + passo;
  const novo = ajustar({ x: centroX - lado / 2, y: centroY - lado / 2, lado }, imagem);
  return ajustar({ x: centroX - novo.lado / 2, y: centroY - novo.lado / 2, lado: novo.lado }, imagem);
}

/** Onde o quadrado está, em 9 lugares (pelo centro dele, em terços da imagem). */
export function lugarDoQuadrado(quadrado, imagem) {
  if (!quadrado || !imagem || !inteiroPositivo(imagem.largura) || !inteiroPositivo(imagem.altura)) return 'meio';
  const cx = (quadrado.x + quadrado.lado / 2) / imagem.largura;
  const cy = (quadrado.y + quadrado.lado / 2) / imagem.altura;
  const terco = (v) => (v < 1 / 3 ? 0 : v > 2 / 3 ? 2 : 1);
  return LUGARES_DO_QUADRADO[terco(cy) * 3 + terco(cx)];
}

/** O quadrado como retângulo (para `blocosDoMosaico` e para a tarja). */
export function retanguloDoQuadrado(quadrado) {
  return quadrado ? { x: quadrado.x, y: quadrado.y, largura: quadrado.lado, altura: quadrado.lado } : null;
}
