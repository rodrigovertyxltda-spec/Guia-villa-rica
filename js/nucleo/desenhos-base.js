// Desenhos do estudo (parte 3 do 3D): a base comum das fachadas, dos cortes, da planta de cobertura, da implantação e
// do quadro de esquadrias. Aqui ficam:
// - o MODELO DO ESTUDO (`modeloDoEstudo`): a planta escolhida (paredes, portas, janelas, cômodos) junto da cena do 3D
//   da mesma obra (js/nucleo/obra-3d.js, receita3d): o pé-direito, o telhado (as MESMAS faces que o 3D desenha), a
//   estrutura sugerida e o lote. Assim o desenho e o 3D não se desencontram: mesmas paredes, vãos e alturas;
// - as PEÇAS DO DESENHO (linha, área, texto, círculo) em centímetros, com y para BAIXO (como o SVG; a altura z vira
//   y = −z). Quem desenha (SVG, PDF, DXF) só conhece essas peças e os estilos de ESTILOS_DO_DESENHO;
// - as contas de geometria (a normal da face, o corte de um polígono por um plano).
//
// Regra pura: sem tela, sem banco, sem relógio. ESTUDO, NÃO PROJETO: o carimbo de toda folha leva AVISO_DOS_DESENHOS,
// e onde aparece número de estrutura vai junto TEXTO_DO_ESTUDO.

import { REFERENCIAS_3D } from './planta-3d.js';
import { metros } from './planta.js';
import { TEXTO_DO_ESTUDO } from './estrutura-sugerida.js';
import { CORES_DOS_MATERIAIS } from './obra-3d.js';
import { quadroDeEsquadrias } from './esquadrias.js';

export { TEXTO_DO_ESTUDO };

/** A nota fixa do carimbo de todo desenho do estudo. */
export const AVISO_DOS_DESENHOS = 'Estudo do app. Não é projeto: para construir, contrate arquiteto ou engenheiro.';

/** O chão de fora (o mesmo do 3D: 10 cm abaixo do piso). */
export const CHAO = -REFERENCIAS_3D.base;

/**
 * Os estilos das peças. Larguras em "linhas finas" (multiplicadas pela linha fina do desenho, f / 12); cores em hex.
 * preenche: cor de dentro da área; traco: cor da linha; tracejado: em linhas finas.
 */
export const ESTILOS_DO_DESENHO = Object.freeze({
  contorno: Object.freeze({ traco: '#1d2130', largura: 1.4 }),
  forte: Object.freeze({ traco: '#1d2130', largura: 2.2 }),
  fina: Object.freeze({ traco: '#1d2130', largura: 0.7 }),
  fundo: Object.freeze({ traco: '#8a8f9c', largura: 0.7 }),
  oculta: Object.freeze({ traco: '#5d6373', largura: 0.8, tracejado: [5, 3] }),
  eixo: Object.freeze({ traco: '#b0303a', largura: 1.2, tracejado: [14, 3, 2, 3] }),
  cota: Object.freeze({ traco: '#4e5472', largura: 0.6 }),
  terreno: Object.freeze({ traco: '#1d2130', largura: 2.6 }),
  terra: Object.freeze({ traco: '#7a6a52', largura: 0.6 }),
  seta: Object.freeze({ traco: '#1d2130', largura: 1.1 }),
  calha: Object.freeze({ traco: '#2f6bff', largura: 2 }),
  telhaCorte: Object.freeze({ traco: '#262a35', largura: 3.6 }),
  // áreas
  parede: Object.freeze({ preenche: '#f3efe6', traco: '#1d2130', largura: 1.1 }),
  base: Object.freeze({ preenche: '#d8d2c6', traco: '#1d2130', largura: 0.9 }),
  faixa: Object.freeze({ preenche: '#e2ddd2', traco: '#1d2130', largura: 0.8 }),
  corte: Object.freeze({ preenche: '#262a35', traco: '#262a35', largura: 0.5 }),
  piso: Object.freeze({ preenche: '#a9a39a', traco: '#262a35', largura: 0.6 }),
  fundacao: Object.freeze({ preenche: '#ece8e0', traco: '#5d6373', largura: 0.8, tracejado: [5, 3] }),
  fundoParede: Object.freeze({ preenche: '#ffffff', traco: '#8a8f9c', largura: 0.7 }),
  fundoVao: Object.freeze({ traco: '#8a8f9c', largura: 0.7 }),
  fundoTelha: Object.freeze({ preenche: '#f6efe9', traco: '#8a8f9c', largura: 0.7 }),
  vidro: Object.freeze({ preenche: '#d6e6f2', traco: '#1d2130', largura: 0.8 }),
  porta: Object.freeze({ preenche: '#e6d3b3', traco: '#1d2130', largura: 0.8 }),
  portao: Object.freeze({ preenche: '#c9d0d8', traco: '#1d2130', largura: 0.8 }),
  vao: Object.freeze({ preenche: '#5a5f6b', traco: '#1d2130', largura: 0.8 }),
  telha: Object.freeze({ preenche: '#e8c3b4', traco: '#1d2130', largura: 1 }),
  lote: Object.freeze({ preenche: '#f2f5ec', traco: '#1d2130', largura: 1.6 }),
  caminho: Object.freeze({ preenche: '#e4e1db', traco: '#8a8f9c', largura: 0.6 }),
  agua: Object.freeze({ preenche: '#cfe8f4', traco: '#5d6373', largura: 0.6 }),
  casa: Object.freeze({ preenche: '#d8d2c6', traco: '#1d2130', largura: 1.4 }),
  etiqueta: Object.freeze({ preenche: '#ffffff', traco: '#1d2130', largura: 0.8 }),
  movel: Object.freeze({ preenche: '#ffffff', traco: '#5d6373', largura: 0.7 }),
  fogo: Object.freeze({ preenche: '#f1dccb', traco: '#1d2130', largura: 1.1 }),
  cabecalho: Object.freeze({ preenche: '#eceae4', traco: '#1d2130', largura: 0.8 }),
  // textos
  texto: Object.freeze({ cor: '#1d2130' }),
  mudo: Object.freeze({ cor: '#4e5472' }),
  corteTexto: Object.freeze({ cor: '#b0303a' }),
  claro: Object.freeze({ cor: '#ffffff' }),
});

// ───────────────────────── números ─────────────────────────

const num = (v, padrao = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : padrao;
};
const r1 = (v) => Math.round(v * 10) / 10;

/** "+2,80", "-0,10", "+0,00": a cota de nível (cm → metros, com sinal). */
export function textoDoNivel(cm) {
  const v = Math.round(num(cm));
  return `${v < 0 ? '-' : '+'}${metros(Math.abs(v))}`;
}

/** A inclinação em %, inteira ("35%"). */
export function textoDaInclinacao(i) {
  return `${Math.round(num(i) * 100)}%`;
}

/** Clareia uma cor hex (t de 0 a 1 vai para o branco). */
export function clarear(hex, t = 0.5) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#eeeeee';
  const v = parseInt(m[1], 16);
  const c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => Math.round(x + (255 - x) * t));
  return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

// ───────────────────────── peças do desenho ─────────────────────────

/**
 * Um desenho novo (vazio).
 * @param {{id: string, nome: string, tipo: string, f: number, escala?: boolean}} o f: a letra base (cm); escala:
 *   false quando o desenho é tabela (sem escala)
 */
export function novoDesenho({ id, nome, tipo, f, escala = true }) {
  return { id, nome, tipo, f, escala, elementos: [], notas: [], estudo: false };
}

/** Linha (aberta) por pontos [[x, y], ...]. */
export function linha(d, pontos, estilo = 'contorno', extra = {}) {
  const pts = pontos.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(([x, y]) => [r1(x), r1(y)]);
  if (pts.length >= 2) d.elementos.push({ t: 'linha', pts, estilo, ...extra });
}

/** Área fechada (com buracos, se houver). */
export function area(d, pontos, estilo = 'parede', extra = {}) {
  const pts = pontos.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(([x, y]) => [r1(x), r1(y)]);
  if (pts.length < 3) return;
  const buracos = (extra.buracos || []).map((b) => b.map(([x, y]) => [r1(x), r1(y)])).filter((b) => b.length >= 3);
  d.elementos.push({ t: 'area', pts, estilo, ...extra, ...(buracos.length ? { buracos } : { buracos: undefined }) });
}

/** Retângulo (área) de x1..x2, y1..y2. */
export function retangulo(d, x1, y1, x2, y2, estilo = 'parede', extra = {}) {
  const [a, b] = [Math.min(x1, x2), Math.max(x1, x2)];
  const [c, e] = [Math.min(y1, y2), Math.max(y1, y2)];
  if (b - a < 0.05 || e - c < 0.05) return;
  area(d, [[a, c], [b, c], [b, e], [a, e]], estilo, extra);
}

/** Os pontos de um retângulo (para buraco). */
export function pontosDoRetangulo(x1, y1, x2, y2) {
  return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
}

/** Texto. tam em cm; ancora: 'start' | 'middle' | 'end'; girar em graus (sentido do SVG). */
export function texto(d, x, y, conteudo, { tam, ancora = 'middle', peso = 400, girar = 0, estilo = 'texto' } = {}) {
  const t = String(conteudo ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return;
  d.elementos.push({ t: 'texto', x: r1(x), y: r1(y), texto: t, tam: r1(tam || d.f), ancora, peso, girar, estilo });
}

/** Círculo. */
export function circulo(d, x, y, r, estilo = 'fina', extra = {}) {
  d.elementos.push({ t: 'circulo', x: r1(x), y: r1(y), r: r1(r), estilo, ...extra });
}

/** Seta cheia (ponta em [x2, y2]). */
export function seta(d, x1, y1, x2, y2, { estilo = 'seta', ponta } = {}) {
  const p = ponta || d.f * 0.7;
  linha(d, [[x1, y1], [x2, y2]], estilo);
  const a = Math.atan2(y2 - y1, x2 - x1);
  const b1 = [x2 - p * Math.cos(a - 0.4), y2 - p * Math.sin(a - 0.4)];
  const b2 = [x2 - p * Math.cos(a + 0.4), y2 - p * Math.sin(a + 0.4)];
  area(d, [[x2, y2], b1, b2], 'corte');
}

/** Cota horizontal de x1 a x2 na altura y (texto em cima). Os riscos de chamada descem/sobem até yRef. */
export function cotaH(d, x1, x2, y, rotulo, { yRef = null, tam } = {}) {
  if (Math.abs(x2 - x1) < 1) return;
  const f = d.f;
  const t = f * 0.3;
  if (yRef !== null) {
    const s = Math.sign(y - yRef) || 1;
    for (const x of [x1, x2]) linha(d, [[x, yRef + s * f * 0.3], [x, y + s * f * 0.3]], 'cota');
  }
  linha(d, [[x1, y], [x2, y]], 'cota');
  for (const x of [x1, x2]) linha(d, [[x - t, y + t], [x + t, y - t]], 'cota');
  const tm = tam || f * 0.75;
  // trecho curto: o número vai ao lado, para não passar por cima das marcas
  if (larguraDoTexto(rotulo, tm) > Math.abs(x2 - x1) * 0.9) texto(d, Math.max(x1, x2) + f * 0.4, y - f * 0.55, rotulo, { tam: tm, estilo: 'mudo', ancora: 'start' });
  else texto(d, (x1 + x2) / 2, y - f * 0.55, rotulo, { tam: tm, estilo: 'mudo' });
}

/** Cota vertical de y1 a y2 na coluna x (texto girado, à esquerda da linha). */
export function cotaV(d, y1, y2, x, rotulo, { xRef = null, tam } = {}) {
  if (Math.abs(y2 - y1) < 1) return;
  const f = d.f;
  const t = f * 0.3;
  if (xRef !== null) {
    const s = Math.sign(x - xRef) || 1;
    for (const y of [y1, y2]) linha(d, [[xRef + s * f * 0.3, y], [x + s * f * 0.3, y]], 'cota');
  }
  linha(d, [[x, y1], [x, y2]], 'cota');
  for (const y of [y1, y2]) linha(d, [[x - t, y + t], [x + t, y - t]], 'cota');
  const tm = tam || f * 0.75;
  // trecho curto (a laje de 12 cm): o número fica deitado, à esquerda da linha
  if (larguraDoTexto(rotulo, tm) > Math.abs(y2 - y1) * 0.9) texto(d, x - f * 0.45, (y1 + y2) / 2, rotulo, { tam: tm, estilo: 'mudo', ancora: 'end' });
  else texto(d, x - f * 0.55, (y1 + y2) / 2, rotulo, { tam: tm, estilo: 'mudo', girar: -90 });
}

/** Cota de nível: triângulo apontando a linha do nível, risco e o texto ("+2,80") à esquerda. */
export function marcaDeNivel(d, x, y, rotulo, { lado = 'esquerda', nome = '' } = {}) {
  const f = d.f;
  const t = f * 0.45;
  linha(d, [[x - f * 1.4, y], [x + f * 1.4, y]], 'fina');
  area(d, [[x, y], [x - t, y - t * 1.3], [x + t, y - t * 1.3]], 'etiqueta');
  const tx = lado === 'esquerda' ? x - f * 1.6 : x + f * 1.6;
  texto(d, tx, y - f * 0.45, rotulo, { tam: f * 0.75, ancora: lado === 'esquerda' ? 'end' : 'start', peso: 600 });
  if (nome) texto(d, tx, y + f * 0.55, nome, { tam: f * 0.62, ancora: lado === 'esquerda' ? 'end' : 'start', estilo: 'mudo' });
}

/** Etiqueta do código da esquadria (P1, J2): o texto numa caixa de cantos retos. */
export function etiquetaDeCodigo(d, x, y, codigo, tam) {
  const t = tam || d.f * 0.62;
  const w = Math.max(2.2, String(codigo).length * 0.62 + 0.8) * t;
  const h = t * 1.45;
  retangulo(d, x - w / 2, y - h / 2, x + w / 2, y + h / 2, 'etiqueta');
  texto(d, x, y, codigo, { tam: t, peso: 700 });
}

/** A caixa de tudo o que o desenho tem (x1, y1, x2, y2). O texto conta pelo tamanho estimado. */
export function caixaDoDesenho(d) {
  const c = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  const por = (x, y) => {
    if (x < c.x1) c.x1 = x;
    if (x > c.x2) c.x2 = x;
    if (y < c.y1) c.y1 = y;
    if (y > c.y2) c.y2 = y;
  };
  for (const e of d.elementos) {
    if (e.t === 'linha' || e.t === 'area') for (const [x, y] of e.pts) por(x, y);
    else if (e.t === 'circulo') { por(e.x - e.r, e.y - e.r); por(e.x + e.r, e.y + e.r); }
    else if (e.t === 'texto') {
      const w = larguraDoTexto(e.texto, e.tam, e.peso);
      const h = e.tam;
      if (e.girar) { por(e.x - h, e.y - w / 2); por(e.x + h, e.y + w / 2); continue; }
      const x0 = e.ancora === 'start' ? e.x : e.ancora === 'end' ? e.x - w : e.x - w / 2;
      por(x0, e.y - h * 0.7);
      por(x0 + w, e.y + h * 0.5);
    }
  }
  if (!Number.isFinite(c.x1)) return { x1: 0, y1: 0, x2: 100, y2: 100 };
  return c;
}

/** Largura estimada de um texto (cm): 0,56 da letra por caractere (0,6 no negrito). */
export function larguraDoTexto(conteudo, tam, peso = 400) {
  return String(conteudo ?? '').length * tam * (peso >= 600 ? 0.6 : 0.56);
}

// ───────────────────────── geometria 3D ─────────────────────────

const NORMAL_DO_LADO = Object.freeze({ '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] });

/** A normal de uma face da cena (a do lado da caixa ou a do polígono). */
export function normalDaFace(f) {
  if (f && Array.isArray(f.normal)) return f.normal.map(Number);
  return NORMAL_DO_LADO[f && f.lado] || [0, 0, 1];
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Corta um polígono (pontos 3D) pelo plano eixo = valor e fica com o lado `manter` ('menos': coordenada ≤ valor).
 * @returns {number[][]} os pontos que sobram (vazio quando nada sobra)
 */
export function recortarPoligono(pontos, eixo, valor, manter = 'menos') {
  const k = { x: 0, y: 1, z: 2 }[eixo];
  const dentro = (p) => (manter === 'menos' ? p[k] <= valor + 1e-6 : p[k] >= valor - 1e-6);
  const saida = [];
  for (let i = 0; i < pontos.length; i += 1) {
    const a = pontos[i];
    const b = pontos[(i + 1) % pontos.length];
    const da = dentro(a);
    const db = dentro(b);
    if (da) saida.push(a);
    if (da !== db) {
      const t = (valor - a[k]) / (b[k] - a[k]);
      saida.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return saida.length >= 3 ? saida : [];
}

/**
 * Onde o plano eixo = valor corta o polígono (convexo): o segmento [p1, p2] (pontos 3D), ou null.
 */
export function cortePeloPlano(pontos, eixo, valor) {
  const k = { x: 0, y: 1, z: 2 }[eixo];
  const achados = [];
  for (let i = 0; i < pontos.length; i += 1) {
    const a = pontos[i];
    const b = pontos[(i + 1) % pontos.length];
    const sa = a[k] - valor;
    const sb = b[k] - valor;
    if (Math.abs(sa) < 1e-6) achados.push(a);
    else if (sa * sb < 0) {
      const t = sa / (sa - sb);
      achados.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  if (achados.length < 2) return null;
  // os dois pontos mais distantes entre si (o polígono é convexo)
  let melhor = null;
  for (let i = 0; i < achados.length; i += 1) {
    for (let j = i + 1; j < achados.length; j += 1) {
      const dd = Math.hypot(achados[i][0] - achados[j][0], achados[i][1] - achados[j][1], achados[i][2] - achados[j][2]);
      if (!melhor || dd > melhor.dd) melhor = { dd, a: achados[i], b: achados[j] };
    }
  }
  return melhor && melhor.dd > 0.5 ? [melhor.a, melhor.b] : null;
}

/**
 * Uma vista de fora (ortogonal), pela direção de onde o observador olha.
 * - 'frente': de quem está na rua (y maior), x para a direita;
 * - 'fundo': do fundo, x para a esquerda;
 * - 'direita': do lado de x maior, a frente à esquerda;
 * - 'esquerda': do lado de x = 0, a frente à direita.
 * h(x, y) é a coordenada na horizontal do desenho; d aponta para o observador.
 */
export function vistaDoLado(lado, W, L) {
  switch (lado) {
    case 'fundo': return { lado, d: [0, -1, 0], largura: W, h: (x) => W - x, ao: 'x' };
    case 'direita': return { lado, d: [1, 0, 0], largura: L, h: (x, y) => L - y, ao: 'y' };
    case 'esquerda': return { lado, d: [-1, 0, 0], largura: L, h: (x, y) => y, ao: 'y' };
    default: return { lado: 'frente', d: [0, 1, 0], largura: W, h: (x) => x, ao: 'x' };
  }
}

/**
 * As faces da cena vistas de um lado, na ordem de desenho (a mais longe primeiro), já no plano do desenho
 * ([h, −z]). Só as que olham para o observador.
 * @param {Array<{pontos: number[][], normal: number[]}>} faces
 */
export function facesNaVista(faces, vista) {
  const lista = [];
  for (const f of faces) {
    const n = f.normal;
    if (dot(n, vista.d) <= 1e-6) continue;
    const pts = f.pontos.map(([x, y, z]) => [vista.h(x, y), -z]);
    let a = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      a += ax * by - bx * ay;
    }
    if (Math.abs(a) / 2 < 1) continue;
    const centro = f.pontos.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((v) => v / f.pontos.length);
    lista.push({ ...f, pts, longe: -dot(centro, vista.d) });
  }
  return lista.sort((a, b) => b.longe - a.longe || a.ordem - b.ordem);
}

/** O estilo da face do telhado pelo material (a cor do material, clara). */
export function estiloDaFace(f) {
  if (f.tipo === 'oitao' || f.material === 'parede') return { estilo: 'parede' };
  if (f.material === 'laje' || f.material === 'concreto') return { estilo: 'faixa' };
  const cor = CORES_DOS_MATERIAIS[f.material];
  return { estilo: 'telha', ...(cor ? { cor: clarear(cor, 0.55) } : {}) };
}

// ───────────────────────── o modelo do estudo ─────────────────────────

/**
 * O modelo dos desenhos: a planta escolhida e o 3D da mesma obra, lidos juntos.
 * @param {{opcao: object, cena?: object|null, tipo?: string, nomeDaObra?: string}} o
 *   opcao: a opção de planta escolhida (gerarPlantas); cena: receita3d(tipo, parametros, {opcao, ...}) com as camadas
 *   de sempre (arquitetura, estrutura, cobertura, paisagismo, terreno)
 * @returns {object|null}
 */
export function modeloDoEstudo({ opcao, cena = null, tipo = '', nomeDaObra = '' } = {}) {
  if (!opcao || !Array.isArray(opcao.pavimentos) || !opcao.pavimentos.length) return null;
  const W = num(opcao.largura);
  const L = num(opcao.comprimento);
  if (!(W > 0 && L > 0)) return null;
  const temCena = Boolean(cena && Array.isArray(cena.pecas));
  const pe = Math.round(num(temCena && cena.medidas && cena.medidas.peDireito, num(opcao.peDireito, 280))) || 280;
  const laje = REFERENCIAS_3D.laje;
  const andar = pe + laje;
  const pavimentos = opcao.pavimentos.map((p, k) => ({ ...p, indice: k, z0: k * andar }));
  const esquadrias = quadroDeEsquadrias(opcao, { peDireito: pe });

  let ordem = 0;
  const facesDe = (p) => p.faces.map((f) => ({
    pontos: f.pontos.map((q) => q.map(Number)), normal: normalDaFace(f), tipo: f.tipo || p.tipo, material: f.material || p.material,
    peca: p.tipo, bloco: p.faces.every((g) => g.lado !== 'n'), caixa: p.caixa, ordem: (ordem += 1),
    ...(p.fogo ? { fogo: p.fogo, camada: p.camada } : {}),
  }));
  const pecas = temCena ? cena.pecas : [];
  // a churrasqueira e o fogão a lenha (peças com `fogo`): a chaminé acima do telhado é da camada cobertura no 3D, mas
  // não é telhado (não entra na cumeeira, na planta de cobertura nem na área do telhado)
  const pecasDosFogos = pecas.filter((p) => p.fogo);
  const cobertura = pecas.filter((p) => p.camada === 'cobertura' && !p.fogo);
  const facesDoTelhado = cobertura.flatMap(facesDe);
  const ehGalpao = tipo === 'galpao' || (temCena && cena.tipo === 'galpao');
  // a estrutura metálica do galpão aparece na fachada e no corte (é ela que fica à vista acima do fechamento)
  const metal = ehGalpao ? pecas.filter((p) => p.camada === 'estrutura' && ['tesoura', 'terca', 'pilar'].includes(p.tipo) && p.material !== 'concreto-fundacao') : [];
  const fundacao = pecas.filter((p) => p.camada === 'estrutura' && ['sapata', 'baldrame'].includes(p.tipo)
    || (p.camada === 'estrutura' && p.tipo === 'pilar' && p.material === 'concreto-fundacao'));
  const paisagismo = pecas.filter((p) => p.camada === 'paisagismo');
  const topoDasParedes = (pavimentos.length - 1) * andar + pe;
  let cumeeira = topoDasParedes;
  const caixaDoTelhado = { x1: 0, x2: W, y1: 0, y2: L };
  for (const f of facesDoTelhado) {
    for (const [x, y, z] of f.pontos) {
      cumeeira = Math.max(cumeeira, z);
      caixaDoTelhado.x1 = Math.min(caixaDoTelhado.x1, x);
      caixaDoTelhado.x2 = Math.max(caixaDoTelhado.x2, x);
      caixaDoTelhado.y1 = Math.min(caixaDoTelhado.y1, y);
      caixaDoTelhado.y2 = Math.max(caixaDoTelhado.y2, y);
    }
  }
  const telhado = temCena && cena.telhado ? { ...cena.telhado } : null;
  const f = Math.max(12, Math.min(48, Math.round(Math.max(W, L, cumeeira + 100) / 38)));
  return {
    tipo: String(tipo || (temCena && cena.tipo) || ''),
    nomeDaObra: String(nomeDaObra || ''),
    opcao,
    W, L, pe, laje, andar, pavimentos,
    esquadrias,
    facesDoTelhado,
    metal: metal.flatMap(facesDe),
    pecasDoMetal: metal,
    fundacao,
    paisagismo,
    telhado,
    estrutura: temCena && cena.estrutura ? cena.estrutura : null,
    lote: temCena && cena.lote ? cena.lote : null,
    presumidos: temCena && Array.isArray(cena.presumidos) ? cena.presumidos : [],
    fogos: temCena && Array.isArray(cena.fogos) ? cena.fogos : [],
    pecasDosFogos,
    facesDosFogos: pecasDosFogos.flatMap(facesDe),
    topoDasParedes,
    cumeeira: Math.round(cumeeira),
    caixaDoTelhado,
    ehGalpao,
    f,
  };
}

/** As paredes de fora de um lado, em todos os pavimentos: [{pav, parede, idx}]. */
export function paredesDoLado(modelo, lado) {
  const saida = [];
  for (const pav of modelo.pavimentos) {
    (pav.paredes || []).forEach((p, idx) => {
      if (p && p.externa && p.lado === lado) saida.push({ pav, parede: p, idx });
    });
  }
  return saida;
}

/** As aberturas de uma parede (portas e janelas), com o tipo ('porta' | 'janela'). */
export function aberturasDaParede(pav, idx) {
  return [
    ...(pav.portas || []).filter((d) => d && d.parede === idx).map((item) => ({ item, qual: 'porta' })),
    ...(pav.janelas || []).filter((j) => j && j.parede === idx).map((item) => ({ item, qual: 'janela' })),
  ];
}
