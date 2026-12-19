// Portão na foto (pedido do dono, 19/12/2026): a pessoa marca os 4 cantos do vão do portão na foto da frente da casa
// e o app desenha o modelo escolhido ali, em perspectiva (homografia dos 4 cantos). As contas ficam aqui; a tela é
// js/telas/portao-na-foto.js.
//
// A homografia é a mesma de "Medir pela foto" (js/nucleo/medir-foto.js). Os cantos têm ordem fixa: 0 = em cima à
// esquerda, 1 = em cima à direita, 2 = embaixo à direita, 3 = embaixo à esquerda (como a pessoa vê a foto).
//
// Regra pura: sem tela, sem rede. As imagens têm o formato do ImageData ({width, height, data: Uint8ClampedArray}).
// Roda também no Node.

import { homografia, inverterHomografia, aplicarHomografia } from './medir-foto.js';

export { aplicarHomografia };

/** Lado maior da cópia de trabalho da foto, em pixels (a mesma conta da "Cor da parede pela foto"). */
export const LADO_DE_TRABALHO = 1280;

/** Lado maior da imagem do portão antes de ir para a foto. */
export const LADO_DO_PORTAO = 900;

/** Os nomes dos cantos, na ordem (para a tela e para o leitor de tela). */
export const NOMES_DOS_CANTOS = Object.freeze([
  'canto de cima à esquerda',
  'canto de cima à direita',
  'canto de baixo à direita',
  'canto de baixo à esquerda',
]);

/** Os textos de quando os cantos não formam um vão. */
export const TEXTOS = Object.freeze({
  'poucos-cantos': 'Faltam cantos. Marque os 4 cantos do vão do portão.',
  'ponto-invalido': 'Um dos cantos ficou fora da foto. Arraste ele de volta.',
  'pontos-juntos': 'Dois cantos ficaram em cima um do outro. Afaste os círculos até os cantos do vão.',
  cruzado: 'Os cantos se cruzaram. Ponha cada círculo no seu canto: os de cima em cima, os da esquerda à esquerda.',
  invertido: 'Os cantos estão trocados de lado. O círculo da esquerda vai no canto da esquerda do vão.',
  'para-dentro': 'Um canto entrou para dentro do vão. Puxe ele para o canto de verdade.',
  pequeno: 'O vão ficou pequeno demais. Afaste os círculos até os cantos do portão.',
  'muito-torto': 'O vão ficou torto demais. Confira se cada círculo está no seu canto.',
});

/** Menor distância entre dois cantos, em fração do lado menor da foto. */
export const DISTANCIA_MINIMA = 0.03;

/** Menor área do vão, em fração da área da foto. */
export const AREA_MINIMA = 0.004;

const ehNumero = (v) => typeof v === 'number' && Number.isFinite(v);
const ehPonto = (p) => Boolean(p) && ehNumero(p.x) && ehNumero(p.y);
const giro = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function recusa(motivo) {
  return { ok: false, motivo, texto: TEXTOS[motivo] };
}

// Os lados [a, b] e [c, d] se cruzam (por dentro)?
function cruzam(a, b, c, d) {
  const o1 = giro(a, b, c);
  const o2 = giro(a, b, d);
  const o3 = giro(c, d, a);
  const o4 = giro(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

/**
 * Confere os 4 cantos do vão, na ordem (cima-esquerda, cima-direita, baixo-direita, baixo-esquerda).
 * @param {Array<{x: number, y: number}>} cantos em pixels da foto
 * @param {{largura: number, altura: number}} foto
 * @returns {{ok: true, area: number} | {ok: false, motivo: string, texto: string}}
 */
export function conferirCantos(cantos, foto) {
  if (!Array.isArray(cantos) || cantos.length !== 4) return recusa('poucos-cantos');
  const largura = foto && ehNumero(foto.largura) ? foto.largura : NaN;
  const altura = foto && ehNumero(foto.altura) ? foto.altura : NaN;
  if (!(largura >= 1 && altura >= 1)) return recusa('ponto-invalido');
  const folga = 0.5;
  for (const p of cantos) {
    if (!ehPonto(p) || p.x < -folga || p.y < -folga || p.x > largura + folga || p.y > altura + folga) return recusa('ponto-invalido');
  }
  const minimo = DISTANCIA_MINIMA * Math.min(largura, altura);
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) if (distancia(cantos[i], cantos[j]) < minimo) return recusa('pontos-juntos');
  }
  const [a, b, c, d] = cantos;
  if (cruzam(a, b, c, d) || cruzam(b, c, d, a)) return recusa('cruzado');
  // Na tela, y cresce para baixo: a volta cima-esquerda → cima-direita → baixo-direita é no sentido do relógio, e o giro
  // de cada canto sai positivo. Todos negativos: a figura está espelhada (esquerda e direita trocadas).
  const giros = [0, 1, 2, 3].map((i) => giro(cantos[i], cantos[(i + 1) % 4], cantos[(i + 2) % 4]));
  const positivos = giros.filter((g) => g > 0).length;
  if (positivos === 0) return recusa('invertido');
  if (positivos < 4) return recusa('para-dentro');
  const area = Math.abs(giro(a, b, c) + giro(a, c, d)) / 2;
  if (area < AREA_MINIMA * largura * altura) return recusa('pequeno');
  // Ângulo muito fechado num canto (quase em linha): a perspectiva fica sem sentido.
  for (let i = 0; i < 4; i++) {
    const p = cantos[i];
    const antes = cantos[(i + 3) % 4];
    const depois = cantos[(i + 1) % 4];
    const seno = giro(antes, p, depois) / (distancia(antes, p) * distancia(p, depois));
    if (!(seno >= 0.12)) return recusa('muito-torto');
  }
  return { ok: true, area };
}

/**
 * A proporção do vão (largura ÷ altura) pela média dos lados opostos. Não é a medida de verdade (a foto pode estar de
 * lado), mas serve para o desenho não sair esticado. Fica entre 0,25 e 5.
 */
export function proporcaoDoVao(cantos) {
  if (!Array.isArray(cantos) || cantos.length !== 4 || !cantos.every(ehPonto)) return 1.45;
  const [a, b, c, d] = cantos;
  const largura = (distancia(a, b) + distancia(d, c)) / 2;
  const altura = (distancia(a, d) + distancia(b, c)) / 2;
  if (!(altura > 0)) return 1.45;
  return Math.max(0.25, Math.min(5, largura / altura));
}

/**
 * O tamanho da imagem do portão para uma proporção: o lado maior em LADO_DO_PORTAO (ou `lado`).
 * @returns {{largura: number, altura: number}}
 */
export function tamanhoDoPortao(proporcao, lado = LADO_DO_PORTAO) {
  const p = ehNumero(proporcao) && proporcao > 0 ? proporcao : 1.45;
  return p >= 1
    ? { largura: lado, altura: Math.max(8, Math.round(lado / p)) }
    : { largura: Math.max(8, Math.round(lado * p)), altura: lado };
}

/** O tamanho da cópia de trabalho: o lado maior cabe em `lado` (sem aumentar foto pequena). */
export function tamanhoDeTrabalho(largura, altura, lado = LADO_DE_TRABALHO) {
  if (!(largura >= 1 && altura >= 1)) return { largura: 0, altura: 0, escala: 0 };
  const escala = Math.min(1, lado / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)), escala };
}

/**
 * Os cantos de começo: um vão no meio da foto, mais para baixo (onde costuma ficar o portão).
 * @returns {Array<{x: number, y: number}>}
 */
export function cantosDeComeco(largura, altura) {
  const x1 = largura * 0.22;
  const x2 = largura * 0.78;
  const y1 = altura * 0.42;
  const y2 = altura * 0.88;
  return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
}

/**
 * A homografia que leva a imagem do portão (retângulo largura × altura) para os 4 cantos da foto.
 * @returns {number[]|null}
 */
export function homografiaDoVao(cantos, largura, altura) {
  if (!(largura > 0 && altura > 0)) return null;
  const retangulo = [{ x: 0, y: 0 }, { x: largura, y: 0 }, { x: largura, y: altura }, { x: 0, y: altura }];
  return homografia(retangulo, cantos);
}

function imagemValida(img) {
  return Boolean(img) && Number.isInteger(img.width) && Number.isInteger(img.height) && img.width > 0 && img.height > 0
    && img.data && img.data.length === img.width * img.height * 4;
}

/** Luz do portão de cima a baixo (um pouco mais claro em cima, um pouco de sombra perto do chão). */
function luzDaAltura(v) {
  return 1.05 - 0.13 * v - (v > 0.93 ? (v - 0.93) * 1.6 : 0);
}

/**
 * Desenha o portão em perspectiva sobre a foto: para cada pixel do vão, a conta volta (homografia inversa) ao ponto
 * do desenho e pega a cor dele (bilinear). A borda do vão sai suave (sem degrau). Os vãos do desenho (alfa 0) deixam
 * a foto aparecer.
 * @param {{width: number, height: number, data: Uint8ClampedArray}} foto
 * @param {{width: number, height: number, data: Uint8ClampedArray}} portao a imagem do portão (com alfa)
 * @param {Array<{x: number, y: number}>} cantos na ordem de NOMES_DOS_CANTOS, em pixels da foto
 * @param {{saida?: {data: Uint8ClampedArray}, luz?: boolean}} [o] saida: onde escrever (de começo, uma cópia da foto)
 * @returns {{ok: true, imagem: object, pixels: number} | {ok: false, motivo: string, texto: string}}
 */
export function portaoNaFoto(foto, portao, cantos, o = {}) {
  if (!imagemValida(foto) || !imagemValida(portao)) return { ok: false, motivo: 'imagem', texto: 'A imagem não abriu.' };
  const conferido = conferirCantos(cantos, { largura: foto.width, altura: foto.height });
  if (!conferido.ok) return conferido;
  const W = portao.width;
  const H = portao.height;
  const Hp = homografiaDoVao(cantos, W, H);
  const inv = Hp && inverterHomografia(Hp);
  if (!inv) return recusa('muito-torto');
  const saida = o.saida && o.saida.data && o.saida.data.length === foto.data.length
    ? o.saida
    : { width: foto.width, height: foto.height, data: new Uint8ClampedArray(foto.data) };
  const luz = o.luz !== false;
  const fw = foto.width;
  const fd = foto.data;
  const sd = saida.data;
  const pd = portao.data;
  const xs = cantos.map((p) => p.x);
  const ys = cantos.map((p) => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const x1 = Math.min(fw - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(foto.height - 1, Math.ceil(Math.max(...ys)));
  const [a, b, c, d, e, f, g, h, k] = inv;
  let pixels = 0;
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const w = g * px + h * py + k;
      if (!(Math.abs(w) > 1e-12)) continue;
      const u = (a * px + b * py + c) / w;
      const v = (d * px + e * py + f) / w;
      // Quanto falta até a beira do desenho, em pixels da foto (pelo tamanho local de um pixel da foto no desenho).
      const w2 = w + g;
      const du = Math.abs((a * (px + 1) + b * py + c) / w2 - u) + Math.abs(((a * px + b * (py + 1) + c) / (w + h)) - u);
      const dv = Math.abs((d * (px + 1) + e * py + f) / w2 - v) + Math.abs(((d * px + e * (py + 1) + f) / (w + h)) - v);
      const beira = Math.min(u / (du || 1), (W - u) / (du || 1), v / (dv || 1), (H - v) / (dv || 1));
      if (beira <= -0.5) continue;
      const cobre = beira >= 0.5 ? 1 : beira + 0.5;
      // A cor do desenho no ponto (u, v), bilinear (com alfa pré-multiplicado, para a beira dos vãos não escurecer).
      const uu = Math.min(W - 1, Math.max(0, u - 0.5));
      const vv = Math.min(H - 1, Math.max(0, v - 0.5));
      const i0 = uu | 0;
      const j0 = vv | 0;
      const i1 = Math.min(W - 1, i0 + 1);
      const j1 = Math.min(H - 1, j0 + 1);
      const fx = uu - i0;
      const fy = vv - j0;
      let r = 0;
      let gg = 0;
      let bb = 0;
      let al = 0;
      const somar = (i, j, peso) => {
        if (peso <= 0) return;
        const q = (j * W + i) * 4;
        const pa = (pd[q + 3] / 255) * peso;
        r += pd[q] * pa;
        gg += pd[q + 1] * pa;
        bb += pd[q + 2] * pa;
        al += pa;
      };
      somar(i0, j0, (1 - fx) * (1 - fy));
      somar(i1, j0, fx * (1 - fy));
      somar(i0, j1, (1 - fx) * fy);
      somar(i1, j1, fx * fy);
      const alfa = al * cobre;
      if (alfa <= 0.002) continue;
      const fator = luz ? luzDaAltura(Math.min(1, Math.max(0, v / H))) : 1;
      const cr = (r / al) * fator;
      const cg = (gg / al) * fator;
      const cb = (bb / al) * fator;
      const q = (y * fw + x) * 4;
      sd[q] = fd[q] + (cr - fd[q]) * alfa;
      sd[q + 1] = fd[q + 1] + (cg - fd[q + 1]) * alfa;
      sd[q + 2] = fd[q + 2] + (cb - fd[q + 2]) * alfa;
      sd[q + 3] = 255;
      pixels++;
    }
  }
  return { ok: true, imagem: saida, pixels };
}

/** O texto para quando os cantos não formam um vão (ou o texto padrão). */
export function textoDoMotivo(motivo) {
  return TEXTOS[motivo] || TEXTOS.cruzado;
}
