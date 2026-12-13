// A foto sem os metadados, antes de ir para a IA (link com IA e servidor do app). Função pura, sem DOM e sem Buffer:
// roda no navegador e no Node, sobre os bytes (Uint8Array).
//
// Por quê: a câmera grava dentro da foto dados que não aparecem na imagem: a posição do GPS, a data, o aparelho, às
// vezes uma miniatura. A IA só precisa dos pixels. Os pixels não mudam (nada é recodificado), então a leitura é a
// mesma e o arquivo nunca cresce.
//
// Lista fechada, a mesma regra de servidor/ia.mjs (limparImagem), que continua limpando de novo no servidor:
// - JPEG: ficam só os segmentos da imagem (SOFn, DHT, DAC, DQT, DRI, SOS, DNL, DHP, EXP e os RSTn), o APP0 JFIF cortado
//   no cabeçalho (sem miniatura) e o APP14 "Adobe" cortado no dele (as cores). Saem APP1 a APP13 e APP15 (EXIF, GPS,
//   XMP, IPTC), comentários e o que vem depois do fim da imagem.
// - PNG: ficam os pedaços da imagem, de cor e de tamanho; saem texto, eXIf, tIME, iCCP e qualquer outro.
// - WEBP: ficam VP8X (só as marcas de transparência e animação), VP8, VP8L, ALPH, ANIM e ANMF; saem EXIF, XMP e ICCP.
// Outro tipo (GIF) ou imagem quebrada: null. Quem chama recodifica pela tela (js/servicos/ia.js) ou não manda a foto.

const SEGMENTOS_DO_JPEG = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf, // SOFn
  0xc4, 0xcc, 0xdb, 0xdd, 0xda, 0xdc, 0xde, 0xdf, // DHT, DAC, DQT, DRI, SOS, DNL, DHP, EXP
]);
const PEDACOS_DO_PNG = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'sBIT', 'bKGD', 'pHYs']);
const PEDACOS_DO_WEBP = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF']);
const PEDACOS_DO_QUADRO = new Set(['ALPH', 'VP8 ', 'VP8L']);
const ASSINATURA_DO_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Os tipos que esta função limpa sem recodificar. */
export const TIPOS_LIMPOS_SEM_RECODIFICAR = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

const latin1 = (b, de, ate) => String.fromCharCode(...b.subarray(de, ate));
const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u32be = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const u32le = (b, i) => b[i] + (b[i + 1] << 8) + (b[i + 2] << 16) + ((b[i + 3] << 24) >>> 0);
const iguais = (b, de, texto) => latin1(b, de, de + texto.length) === texto;

function juntar(partes) {
  const total = partes.reduce((s, p) => s + p.length, 0);
  const saida = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    saida.set(p, i);
    i += p.length;
  }
  return saida;
}

/** O tipo da imagem pelos primeiros bytes (JPEG, PNG, WEBP), ou null. */
export function tipoPelosBytes(b) {
  if (!(b instanceof Uint8Array) || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (ASSINATURA_DO_PNG.every((v, k) => b[k] === v)) return 'image/png';
  if (iguais(b, 0, 'RIFF') && iguais(b, 8, 'WEBP')) return 'image/webp';
  return null;
}

function segmentoDoJpeg(marca, dados) {
  const t = dados.length + 2;
  return juntar([Uint8Array.of(0xff, marca, t >> 8, t & 0xff), dados]);
}

function limparJpeg(b) {
  const partes = [Uint8Array.of(0xff, 0xd8)];
  let i = 2;
  let comImagem = false;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    let k = i + 1;
    while (k < b.length && b[k] === 0xff) k += 1;
    if (k >= b.length) return null;
    const marca = b[k];
    if (marca === 0xd9) {
      partes.push(Uint8Array.of(0xff, 0xd9));
      return comImagem ? juntar(partes) : null;
    }
    if (marca === 0x00) return null;
    if ((marca >= 0xd0 && marca <= 0xd7) || marca === 0x01) {
      partes.push(Uint8Array.of(0xff, marca));
      i = k + 1;
      continue;
    }
    if (k + 2 >= b.length) return null;
    const tamanho = u16be(b, k + 1);
    const fim = k + 1 + tamanho;
    if (tamanho < 2 || fim > b.length) return null;
    const dados = b.subarray(k + 3, fim);
    if (SEGMENTOS_DO_JPEG.has(marca)) partes.push(Uint8Array.of(0xff, marca), b.subarray(k + 1, fim));
    else if (marca === 0xe0 && dados.length >= 14 && iguais(dados, 0, 'JFIF\0')) {
      const cabeca = dados.slice(0, 14);
      cabeca[12] = 0; // sem miniatura
      cabeca[13] = 0;
      partes.push(segmentoDoJpeg(0xe0, cabeca));
    } else if (marca === 0xee && dados.length >= 12 && iguais(dados, 0, 'Adobe')) {
      partes.push(segmentoDoJpeg(0xee, dados.slice(0, 12)));
    }
    i = fim;
    if (marca === 0xda) {
      // Dados da imagem: até a próxima marca que não é 0x00 (0xFF escapado), RST nem enchimento.
      let p = i;
      while (p < b.length) {
        if (b[p] !== 0xff) {
          p += 1;
          continue;
        }
        const n = b[p + 1];
        if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) p += 2;
        else if (n === 0xff) p += 1;
        else break;
      }
      if (p >= b.length) return null;
      partes.push(b.subarray(i, p));
      comImagem = true;
      i = p;
    }
  }
  return null;
}

function limparPng(b) {
  const partes = [b.subarray(0, 8)];
  let i = 8;
  let primeiro = true;
  let comImagem = false;
  while (i + 12 <= b.length) {
    const tamanho = u32be(b, i);
    const tipo = latin1(b, i + 4, i + 8);
    const fim = i + 12 + tamanho;
    if (!/^[A-Za-z]{4}$/.test(tipo) || fim > b.length) return null;
    if (primeiro && tipo !== 'IHDR') return null;
    primeiro = false;
    if (PEDACOS_DO_PNG.has(tipo)) partes.push(b.subarray(i, fim));
    if (tipo === 'IDAT') comImagem = true;
    if (tipo === 'IEND') return comImagem ? juntar(partes) : null;
    i = fim;
  }
  return null;
}

function pedacosDoRiff(b, inicio, fim) {
  const lista = [];
  let i = inicio;
  while (i + 8 <= fim) {
    const tipo = latin1(b, i, i + 4);
    const tamanho = u32le(b, i + 4);
    const fimDosDados = i + 8 + tamanho;
    if (!/^[A-Za-z0-9 ]{4}$/.test(tipo) || fimDosDados > fim) return null;
    lista.push({ tipo, dados: b.subarray(i + 8, fimDosDados) });
    i = Math.min(fimDosDados + (tamanho % 2), fim);
  }
  return lista;
}

function pedacoDoWebp(tipo, dados) {
  const c = new Uint8Array(8);
  for (let k = 0; k < 4; k += 1) c[k] = tipo.charCodeAt(k);
  const t = dados.length;
  c[4] = t & 0xff; c[5] = (t >> 8) & 0xff; c[6] = (t >> 16) & 0xff; c[7] = (t >>> 24) & 0xff;
  return juntar([c, dados, new Uint8Array(t % 2)]);
}

function limparWebp(b) {
  const tamanhoDoRiff = u32le(b, 4);
  if (tamanhoDoRiff + 8 > b.length || tamanhoDoRiff < 4) return null;
  const pedacos = pedacosDoRiff(b, 12, 8 + tamanhoDoRiff);
  if (!pedacos) return null;
  const partes = [];
  let comImagem = false;
  for (const { tipo, dados } of pedacos) {
    if (!PEDACOS_DO_WEBP.has(tipo)) continue;
    if (tipo === 'VP8X') {
      if (dados.length < 10) return null;
      const novo = dados.slice(0, 10);
      novo[0] &= 0x10 | 0x02; // só transparência e animação
      partes.push(pedacoDoWebp(tipo, novo));
    } else if (tipo === 'ANMF') {
      if (dados.length < 16) return null;
      const dentro = pedacosDoRiff(dados, 16, dados.length);
      if (!dentro) return null;
      const quadro = dentro.filter((x) => PEDACOS_DO_QUADRO.has(x.tipo)).map((x) => pedacoDoWebp(x.tipo, x.dados));
      if (!quadro.length) continue;
      partes.push(pedacoDoWebp(tipo, juntar([dados.subarray(0, 16), ...quadro])));
      comImagem = true;
    } else {
      partes.push(pedacoDoWebp(tipo, dados));
      if (tipo === 'VP8 ' || tipo === 'VP8L') comImagem = true;
    }
  }
  if (!comImagem) return null;
  const corpo = juntar(partes);
  const cabeca = new Uint8Array(12);
  cabeca.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  const t = corpo.length + 4;
  cabeca[4] = t & 0xff; cabeca[5] = (t >> 8) & 0xff; cabeca[6] = (t >> 16) & 0xff; cabeca[7] = (t >>> 24) & 0xff;
  cabeca.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return juntar([cabeca, corpo]);
}

/**
 * Os bytes da imagem sem os metadados (EXIF, GPS, XMP, comentários, texto). null quando a imagem está quebrada, não
 * é do tipo dito ou é de outro tipo (GIF).
 * @param {Uint8Array} bytes
 * @param {string} tipo 'image/jpeg' | 'image/png' | 'image/webp'
 * @returns {Uint8Array|null}
 */
export function semMetadados(bytes, tipo) {
  if (!(bytes instanceof Uint8Array) || tipoPelosBytes(bytes) !== String(tipo).toLowerCase()) return null;
  try {
    if (tipoPelosBytes(bytes) === 'image/jpeg') return limparJpeg(bytes);
    if (tipoPelosBytes(bytes) === 'image/png') return limparPng(bytes);
    if (tipoPelosBytes(bytes) === 'image/webp') return limparWebp(bytes);
  } catch {
    return null;
  }
  return null;
}
