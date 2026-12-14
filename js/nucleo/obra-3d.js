// 3D de qualquer obra: o motor de peças e as receitas por tipo de obra (pedido do dono, 13/12/2026: "3D de todas as
// obras").
//
// Regra pura: sem tela, sem banco, sem relógio e sem sorteio. Os mesmos parâmetros dão sempre a mesma cena, na mesma
// ordem. Quem desenha é a câmera de js/nucleo/planta-3d.js (`cena`), num <canvas> 2D, sem WebGL.
//
// A CENA é uma lista de PEÇAS. Cada peça tem:
// - tipo (parede, pilar, viga, sapata, baldrame, laje, piso, telhado, oitao, cumeeira, telha, tesoura, terca,
//   contraventamento, fechamento, porta, janela, portao, degrau, guarda-corpo, muro, piscina, agua, deck, arvore,
//   arbusto, gramado, terreno...);
// - camada: 'arquitetura', 'estrutura', 'cobertura', 'fechamento', 'instalacoes', 'paisagismo' ou 'terreno' (a tela
//   liga e desliga);
// - material (e a cor do material, quando não é a cor do tema): o que a parte 3 usa para acabamentos e cores;
// - nivel (0 por padrão): a telha (2) e o oitão (1) ficam por cima do que está embaixo deles;
// - caixa (x1..x2, y1..y2, z1..z2) e faces: as dos lados da caixa ('+x', '-x', '+y', '-y', '+z') ou com uma normal
//   qualquer (o telhado, a tesoura, a copa da árvore).
// Unidades: CENTÍMETROS. x da esquerda para a direita; y do FUNDO (0) para a FRENTE (a rua); z para cima, a partir do
// piso (z = 0). O chão de fora fica em z = -10.
//
// RECEITA: `receita3d(tipo, parametros, opcoes)` devolve a cena da obra a partir dos MESMOS parâmetros do orçamento
// (completados pelo modelo do tipo, como a calculadora faz), com a lista do que o app supôs (`presumidos`), o resumo
// (medidas, estrutura sugerida para estudo e os números do orçamento) e as camadas que a cena tem. Somar um tipo de
// obra é somar uma função em RECEITAS (a parte 2 somou os outros tipos, o paisagismo da casa e as instalações em linhas).
//
// Vistas de projeto (parte 3): a cena é uma só; frente, lado e por cima saem da câmera (vistas prontas e a projeção
// isométrica, que é paralela), e o corte sai de `cortar(cena, {eixo, valor, manter})`, que tira as peças de um lado do
// plano. Cada peça leva o material: acabamentos e cores entram pela peça, sem mudar o desenho.

import {
  REFERENCIAS_3D, eixosDasParedes, maquete, validarOpcao, limparNome,
} from './planta-3d.js';
import { completar, estimar, calcular } from './estimador.js';
import {
  TELHAS, TEXTO_DO_ESTUDO, VALORES_DE_ESTUDO, acoDoGalpaoKgM2, cargaNoPilar, espacamentoDasTercas, numerosDoOrcamento, perfilDoVao,
  sugerirLaje, sugerirPilar, sugerirSapata, sugerirTesoura, sugerirViga,
} from './estrutura-sugerida.js';
import { aplicarEstilo, fraseDoEstilo, marcarFachada, normalizarParametros3d, telhadoComEstilo } from './estilo-3d.js';
import {
  FOGOS, alturaDaChamine, caixaNoFogo, fogosDaObra, fogosQueNaoCouberam, pontoNoFogo, posicionarFogos,
} from './churrasqueira-fogao.js';

export { TEXTO_DO_ESTUDO };

/** As camadas, na ordem dos botões. */
export const CAMADAS = Object.freeze(['arquitetura', 'estrutura', 'cobertura', 'fechamento', 'instalacoes', 'paisagismo', 'terreno']);

/** Cores dos materiais que não seguem o tema (o resto, quem desenha tira do tema). */
export const CORES_DOS_MATERIAIS = Object.freeze({
  'telha-ceramica': '#b4593a',
  'telha-fibrocimento': '#9aa1a6',
  'telha-metalica': '#8fa3b3',
  policarbonato: '#bfe0f0',
  concreto: '#a9a39a',
  'concreto-fundacao': '#8e877d',
  aco: '#5b7088',
  'aco-tesoura': '#6f8299',
  contraventamento: '#c0603a',
  'fechamento-metalico': '#c9d2da',
  bloco: '#c8beb0',
  portao: '#6b7d8f',
  'piso-concreto': '#b8b4ac',
  laje: '#bdb7ad',
  terreno: '#a89a7e',
  gramado: '#7fae5d',
  folha: '#4f8f45',
  tronco: '#7a5a3c',
  agua: '#5fb2d9',
  deck: '#b98a5a',
  madeira: '#b98a5a',
  'chapa-xadrez': '#8c96a0',
  'placa-cimenticia': '#cfc9bd',
  muro: '#d7cfc2',
  'destaque-piso': '#e0a24f',
  'destaque-parede': '#efc377',
  'destaque-teto': '#f3d9a4',
  'destaque-porta': '#d98c3f',
  'destaque-vazamento': '#3fb0e8',
  eletroduto: '#e8a33d',
  'agua-fria': '#3f7fd9',
  'agua-quente': '#d9483f',
  esgoto: '#8a7a6a',
  gas: '#e2c93a',
  cobre: '#b8733a',
  tomada: '#f2f2ee',
  quadro: '#9aa3ab',
  aparelho: '#e9ecee',
  'caixa-dagua': '#4f7fae',
  forro: '#f1eee8',
  tela: '#9aa6b0',
  espelho: '#cfd8de',
  'espelho-borda': '#7d8a93',
  'meio-fio': '#9c978f',
  asfalto: '#5d5d5d',
  brita: '#a39d93',
  aluminio: '#b9c0c6',
  ferro: '#4c5258',
  inox: '#c8ced3',
  pvc: '#eef0f0',
  'madeira-escura': '#8b5e3c',
  'painel-solar': '#2c3e66',
  terra: '#9b7f5c',
  louca: '#f4f4f2',
  granito: '#5b5550',
  'concreto-claro': '#c9c4bb',
  intertravado: '#b07a5a',
  'intertravado-2': '#9a6a4e',
  pedra: '#d8cfc0',
  azulejo: '#dfe6e8',
  armario: '#c7a27a',
  lajota: '#c4704f',
  arame: '#8d949a',
  'arame-farpado': '#6d7378',
  tijolo: '#b5653f',
  'piscina-parede': '#7cc4e0',
  'fita-led': '#fff2a8',
  refratario: '#d9b48c',
  'reboco-fogao': '#b9553d',
  'chapa-fogao': '#3b3f44',
  'tubo-chamine': '#4a4f55',
});

const CAMADA_PADRAO = 'arquitetura';
const LADOS_DE_PE = Object.freeze(['-x', '+x', '-y', '+y', '+z']);
const CHAO = -REFERENCIAS_3D.base; // o chão de fora, embaixo do piso

// ───────────────────────── números e texto ─────────────────────────

function numero(v, padrao = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : padrao;
}

function arred(v, casas = 0) {
  const f = 10 ** casas;
  return Math.round(v * f) / f;
}

/** "7,85" (número de conversa, sem zeros à toa; milhar com ponto). */
export function textoDoNumero(v, casas = 2) {
  const n = arred(numero(v), casas);
  const [int, dec] = Math.abs(n).toFixed(casas).split('.');
  const milhar = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fra = dec ? dec.replace(/0+$/, '') : '';
  return `${n < 0 ? '-' : ''}${milhar}${fra ? `,${fra}` : ''}`;
}

const metros = (cm) => `${textoDoNumero(cm / 100)} m`;
const porcento = (f) => `${textoDoNumero(f * 100, 0)}%`;

// ───────────────────────── geometria ─────────────────────────

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const soma = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vezes = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const pontoV = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const t = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / t, a[1] / t, a[2] / t];
};
const r3 = (p) => p.map((v) => arred(v, 2));

/** Face de um lado de uma caixa (mesmo formato de js/nucleo/planta-3d.js). */
function faceDoLado(lado, c) {
  const [x1, x2, y1, y2, z1, z2] = [c.x1, c.x2, c.y1, c.y2, c.z1, c.z2];
  let pontos;
  if (lado === '-x' || lado === '+x') {
    if (!(y2 > y1) || !(z2 > z1)) return null;
    const x = lado === '-x' ? x1 : x2;
    pontos = [[x, y1, z1], [x, y2, z1], [x, y2, z2], [x, y1, z2]];
  } else if (lado === '-y' || lado === '+y') {
    if (!(x2 > x1) || !(z2 > z1)) return null;
    const y = lado === '-y' ? y1 : y2;
    pontos = [[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2]];
  } else {
    if (!(x2 > x1) || !(y2 > y1)) return null;
    pontos = [[x1, y1, z2], [x2, y1, z2], [x2, y2, z2], [x1, y2, z2]];
  }
  return { lado, pontos };
}

/**
 * Face plana com normal qualquer (polígono convexo). `fora`: para que lado a face olha (a normal é virada para ele).
 * Pontos repetidos em seguida saem (a pirâmide vira triângulo).
 */
export function poligono(pontos, fora) {
  const p = [];
  for (const q of pontos) {
    const v = r3(q);
    const ult = p[p.length - 1];
    if (!ult || Math.hypot(v[0] - ult[0], v[1] - ult[1], v[2] - ult[2]) > 0.01) p.push(v);
  }
  while (p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1], p[0][2] - p[p.length - 1][2]) <= 0.01) p.pop();
  if (p.length < 3) return null;
  // normal de Newell
  let n = [0, 0, 0];
  for (let i = 0; i < p.length; i += 1) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    n = soma(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]);
  }
  if (Math.hypot(n[0], n[1], n[2]) < 1e-6) return null;
  n = unit(n);
  if (fora && pontoV(n, fora) < 0) {
    p.reverse();
    n = vezes(n, -1);
  }
  return { lado: 'n', normal: n.map((v) => arred(v, 5) || 0), pontos: p };
}

function caixaDosPontos(faces) {
  const c = { x1: Infinity, x2: -Infinity, y1: Infinity, y2: -Infinity, z1: Infinity, z2: -Infinity };
  for (const f of faces) {
    for (const [x, y, z] of f.pontos) {
      if (x < c.x1) c.x1 = x;
      if (x > c.x2) c.x2 = x;
      if (y < c.y1) c.y1 = y;
      if (y > c.y2) c.y2 = y;
      if (z < c.z1) c.z1 = z;
      if (z > c.z2) c.z2 = z;
    }
  }
  return c;
}

/**
 * Uma peça da cena.
 * @param {{tipo: string, camada?: string, material?: string, cor?: string|null, nivel?: number, opacidade?: number,
 *   contorno?: boolean, faces: object[], caixa?: object, pavimento?: number}} o
 */
export function peca(o) {
  const faces = (o.faces || []).filter(Boolean);
  if (!faces.length) return null;
  const material = o.material || o.tipo;
  const cor = o.cor !== undefined ? o.cor : (Object.hasOwn(CORES_DOS_MATERIAIS, material) ? CORES_DOS_MATERIAIS[material] : null);
  return {
    tipo: o.tipo,
    camada: CAMADAS.includes(o.camada) ? o.camada : CAMADA_PADRAO,
    material,
    cor,
    nivel: numero(o.nivel, 0),
    contorno: o.contorno !== false,
    ...(o.opacidade !== undefined ? { opacidade: o.opacidade } : {}),
    pavimento: Number.isInteger(o.pavimento) ? o.pavimento : 0,
    caixa: o.caixa || caixaDosPontos(faces),
    faces,
  };
}

/** Caixa alinhada aos eixos (pilar, viga, sapata, laje, piso, degrau, painel...). */
export function bloco(o, c, lados = LADOS_DE_PE) {
  if (!(c.x2 > c.x1) || !(c.y2 > c.y1) || !(c.z2 >= c.z1)) return null;
  return peca({ ...o, caixa: { ...c }, faces: lados.map((l) => faceDoLado(l, c)) });
}

/**
 * Barra reta de seção quadrada entre dois pontos (banzo e diagonal da tesoura, contraventamento, corrimão).
 * @param {number[]} p1
 * @param {number[]} p2
 * @param {number} secao cm
 */
export function barra(o, p1, p2, secao = 8) {
  const eixo = sub(p2, p1);
  if (Math.hypot(eixo[0], eixo[1], eixo[2]) < 0.5) return null;
  const u = unit(eixo);
  const ref = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const v = unit(cruz(u, ref));
  const w = unit(cruz(v, u));
  const s = secao / 2;
  const canto = (p, a, b) => soma(soma(p, vezes(v, a * s)), vezes(w, b * s));
  const quatro = (p) => [canto(p, -1, -1), canto(p, 1, -1), canto(p, 1, 1), canto(p, -1, 1)];
  const A = quatro(p1);
  const B = quatro(p2);
  const faces = [];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const meio = vezes(soma(soma(A[i], A[j]), soma(B[i], B[j])), 0.25);
    const centro = vezes(soma(p1, p2), 0.5);
    faces.push(poligono([A[i], A[j], B[j], B[i]], sub(meio, centro)));
  }
  faces.push(poligono(A, vezes(u, -1)));
  faces.push(poligono(B, u));
  return peca({ ...o, faces });
}

/**
 * Parede reta alinhada a um eixo, com vãos (porta, janela, portão). `eixo`: 'x' (a parede corre em x) ou 'y'.
 * a1..a2: o trecho no eixo; t1..t2: a espessura; z1..z2: a altura; vaos: [{a1, a2, z1, z2}].
 * Devolve as peças (um bloco por trecho cheio).
 */
export function parede(o, { eixo = 'x', a1, a2, t1, t2, z1 = 0, z2, vaos = [] }) {
  const pecas = [];
  if (!(a2 > a1) || !(t2 > t1) || !(z2 > z1)) return pecas;
  const cortes = vaos
    .map((v) => ({ a1: Math.max(a1, v.a1), a2: Math.min(a2, v.a2), z1: Math.max(z1, v.z1), z2: Math.min(z2, v.z2) }))
    .filter((v) => v.a2 > v.a1 && v.z2 > v.z1);
  const marcas = [...new Set([a1, a2, ...cortes.flatMap((v) => [v.a1, v.a2])])].sort((x, y) => x - y);
  const solidosDe = (c1, c2) => {
    let partes = [[z1, z2]];
    for (const v of cortes.filter((x) => x.a1 <= c1 && x.a2 >= c2)) {
      const novas = [];
      for (const [p, q] of partes) {
        if (v.z2 <= p || v.z1 >= q) { novas.push([p, q]); continue; }
        if (v.z1 > p) novas.push([p, v.z1]);
        if (v.z2 < q) novas.push([v.z2, q]);
      }
      partes = novas;
    }
    return partes.filter(([p, q]) => q > p);
  };
  const colunas = [];
  for (let i = 0; i + 1 < marcas.length; i += 1) {
    const solidos = solidosDe(marcas[i], marcas[i + 1]);
    const ult = colunas[colunas.length - 1];
    if (ult && JSON.stringify(ult.solidos) === JSON.stringify(solidos)) ult.c2 = marcas[i + 1];
    else colunas.push({ c1: marcas[i], c2: marcas[i + 1], solidos });
  }
  const caixaDe = (b1, b2, zz1, zz2) => (eixo === 'x'
    ? { x1: b1, x2: b2, y1: t1, y2: t2, z1: zz1, z2: zz2 }
    : { x1: t1, x2: t2, y1: b1, y2: b2, z1: zz1, z2: zz2 });
  const compridas = eixo === 'x' ? ['-y', '+y', '+z'] : ['-x', '+x', '+z'];
  const [menos, mais] = eixo === 'x' ? ['-x', '+x'] : ['-y', '+y'];
  const expostos = (zz1, zz2, vizinho) => {
    if (!vizinho) return [[zz1, zz2]];
    let partes = [[zz1, zz2]];
    for (const [p, q] of vizinho.solidos) {
      const novas = [];
      for (const [a, b] of partes) {
        if (q <= a || p >= b) { novas.push([a, b]); continue; }
        if (p > a) novas.push([a, p]);
        if (q < b) novas.push([q, b]);
      }
      partes = novas;
    }
    return partes.filter(([a, b]) => b > a);
  };
  colunas.forEach((col, i) => {
    for (const [zz1, zz2] of col.solidos) {
      const c = caixaDe(col.c1, col.c2, zz1, zz2);
      const faces = compridas.map((l) => faceDoLado(l, c));
      for (const [e1, e2] of expostos(zz1, zz2, colunas[i - 1])) faces.push(faceDoLado(menos, { ...c, z1: e1, z2: e2 }));
      for (const [e1, e2] of expostos(zz1, zz2, colunas[i + 1])) faces.push(faceDoLado(mais, { ...c, z1: e1, z2: e2 }));
      const p = peca({ ...o, caixa: c, faces });
      if (p) pecas.push(p);
    }
  });
  return pecas;
}

/**
 * Telhado (ou telha) sobre um retângulo: 'duas-aguas', 'uma-agua', 'quatro-aguas' ou 'laje-plana'.
 * z: a altura do apoio na linha das paredes (o beiral desce a partir dela); cumeeira: 'x' ou 'y' (a direção da
 * cumeeira; padrão: a do lado maior); oitao: fecha as pontas (duas águas e uma água) com o material do oitão;
 * testeira: a borda da água em cm (duas águas), para o telhado não parecer uma folha.
 * @returns {{pecas: object[], cumeeiraZ: number, areaM2: number}}
 */
export function telhado(o, { forma = 'duas-aguas', x1, x2, y1, y2, z, inclinacao = 0.3, beiral = 60, cumeeira, oitao = null, espessura = 12, testeira = 0 }) {
  const pecas = [];
  const W = x2 - x1;
  const L = y2 - y1;
  const i = Math.max(0, inclinacao);
  const b = Math.max(0, beiral);
  const base = { ...o, nivel: o.nivel ?? 2 };
  const add = (p) => { if (p) pecas.push(p); };
  // as faces do oitão (material da parede), em pares [pontos, fora]
  const oitoes = (lista) => {
    const out = [];
    for (let k = 0; k < lista.length; k += 2) {
      const f = poligono(lista[k], lista[k + 1]);
      if (f) out.push({ ...f, tipo: 'oitao', material: oitao.material || 'parede', cor: oitao.cor ?? null });
    }
    return out;
  };
  if (forma === 'laje-plana') {
    add(bloco({ ...o, tipo: 'laje', nivel: 0 }, { x1, x2, y1, y2, z1: z, z2: z + espessura }));
    const alto = 60;
    const t = 15;
    const zt = z + espessura;
    for (const c of [
      { x1, x2, y1, y2: y1 + t }, { x1, x2, y1: y2 - t, y2 },
      { x1, x2: x1 + t, y1: y1 + t, y2: y2 - t }, { x1: x2 - t, x2, y1: y1 + t, y2: y2 - t },
    ]) add(bloco({ ...o, tipo: 'platibanda', nivel: 0, material: oitao && oitao.material ? oitao.material : 'parede', cor: oitao ? oitao.cor : null }, { ...c, z1: zt, z2: zt + alto }));
    return { pecas, cumeeiraZ: zt + alto, areaM2: arred((W * L) / 1e4, 2) };
  }
  const porY = cumeeira ? cumeeira === 'y' : L >= W; // a cumeeira corre em y
  // trabalha num sistema (u: através das águas, v: ao longo da cumeeira) e volta para x, y
  const [u1, u2, v1, v2] = porY ? [x1, x2, y1, y2] : [y1, y2, x1, x2];
  const P = (u, v, zz) => (porY ? [u, v, zz] : [v, u, zz]);
  const fora = (du, dv, dz) => (porY ? [du, dv, dz] : [dv, du, dz]);
  const um = u2 - u1;
  let area = 0;
  if (forma === 'uma-agua') {
    // cai para a frente (u maior é a frente quando a cumeeira corre em x; senão, cai para a esquerda)
    const alto = z + um * i;
    // o oitão vai na mesma peça e antes da água: a água, por cima, cobre o que deve cobrir em qualquer giro
    const faces = oitao ? oitoes([
      [P(u1, v1, z), P(u2, v1, z), P(u1, v1, alto)], fora(0, -1, 0),
      [P(u1, v2, z), P(u2, v2, z), P(u1, v2, alto)], fora(0, 1, 0),
      [P(u1, v1, z), P(u1, v2, z), P(u1, v2, alto), P(u1, v1, alto)], fora(-1, 0, 0),
    ]) : [];
    faces.push(poligono([P(u1 - b, v1 - b, alto + b * i), P(u1 - b, v2 + b, alto + b * i), P(u2 + b, v2 + b, z - b * i), P(u2 + b, v1 - b, z - b * i)], [0, 0, 1]));
    add(peca({ ...base, faces }));
    area = ((um + 2 * b) * Math.hypot(1, i) * (v2 - v1 + 2 * b)) / 1e4;
    return { pecas, cumeeiraZ: alto + b * i, areaM2: arred(area, 2) };
  }
  const um2 = um / 2;
  const meio = u1 + um2;
  const topo = z + um2 * i;
  if (forma === 'quatro-aguas') {
    const ze = z - b * i;
    const r1 = v1 + um2;
    const r2 = Math.max(r1, v2 - um2);
    const a = u1 - b;
    const c = u2 + b;
    const v1b = v1 - b;
    const v2b = v2 + b;
    add(peca({ ...base, faces: [poligono([P(a, v1b, ze), P(a, v2b, ze), P(meio, r2, topo), P(meio, r1, topo)], fora(-1, 0, 1))] }));
    add(peca({ ...base, faces: [poligono([P(c, v1b, ze), P(c, v2b, ze), P(meio, r2, topo), P(meio, r1, topo)], fora(1, 0, 1))] }));
    add(peca({ ...base, faces: [poligono([P(a, v1b, ze), P(c, v1b, ze), P(meio, r1, topo)], fora(0, -1, 1))] }));
    add(peca({ ...base, faces: [poligono([P(a, v2b, ze), P(c, v2b, ze), P(meio, r2, topo)], fora(0, 1, 1))] }));
    if (r2 > r1) add(bloco({ ...o, tipo: 'cumeeira', nivel: 3 }, porY ? { x1: meio - 8, x2: meio + 8, y1: r1, y2: r2, z1: topo - 2, z2: topo + 5 } : { x1: r1, x2: r2, y1: meio - 8, y2: meio + 8, z1: topo - 2, z2: topo + 5 }));
    area = ((um + 2 * b) * (v2 - v1 + 2 * b) * Math.hypot(1, i)) / 1e4;
    return { pecas, cumeeiraZ: topo + 5, areaM2: arred(area, 2) };
  }
  // duas águas (com a testeira: a borda da água, de `testeira` cm, no beiral e nas pontas)
  // Uma peça só: os oitões primeiro (fecham a ponta até a linha do telhado), depois as águas e as testeiras. Peças
  // separadas deixavam o oitão, num ciclo do algoritmo do pintor, por cima da água de trás (o triângulo claro).
  const ze = z - b * i;
  const e = Math.max(0, testeira);
  const faces = oitao ? oitoes([
    [P(u1, v1, z), P(u2, v1, z), P(meio, v1, topo)], fora(0, -1, 0),
    [P(u1, v2, z), P(u2, v2, z), P(meio, v2, topo)], fora(0, 1, 0),
  ]) : [];
  for (const [ub, lado] of [[u1 - b, -1], [u2 + b, 1]]) {
    faces.push(poligono([P(ub, v1 - b, ze), P(ub, v2 + b, ze), P(meio, v2 + b, topo), P(meio, v1 - b, topo)], fora(lado, 0, 1)));
  }
  if (e > 0) {
    for (const [ub, lado] of [[u1 - b, -1], [u2 + b, 1]]) {
      faces.push(poligono([P(ub, v1 - b, ze), P(ub, v2 + b, ze), P(ub, v2 + b, ze - e), P(ub, v1 - b, ze - e)], fora(lado, 0, 0)));
      faces.push(poligono([P(ub, v1 - b, ze), P(meio, v1 - b, topo), P(meio, v1 - b, topo - e), P(ub, v1 - b, ze - e)], fora(0, -1, 0)));
      faces.push(poligono([P(ub, v2 + b, ze), P(meio, v2 + b, topo), P(meio, v2 + b, topo - e), P(ub, v2 + b, ze - e)], fora(0, 1, 0)));
    }
  }
  add(peca({ ...base, faces }));
  add(bloco({ ...o, tipo: 'cumeeira', nivel: 3 }, porY
    ? { x1: meio - 8, x2: meio + 8, y1: v1 - b, y2: v2 + b, z1: topo - 2, z2: topo + 5 }
    : { x1: v1 - b, x2: v2 + b, y1: meio - 8, y2: meio + 8, z1: topo - 2, z2: topo + 5 }));
  area = ((um + 2 * b) * Math.hypot(1, i) * (v2 - v1 + 2 * b)) / 1e4;
  return { pecas, cumeeiraZ: topo + 5, areaM2: arred(area, 2) };
}

/** O chão em volta da obra (uma moldura de `margem` cm, com a borda do terreno). */
export function terreno(o, { x1, x2, y1, y2, margem = 150, z = CHAO, profundidade = 30 }) {
  const m = Math.max(10, margem);
  const base = { tipo: 'terreno', camada: 'terreno', material: 'terreno', contorno: false, ...o };
  const tiras = [
    { x1: x1 - m, x2: x2 + m, y1: y2, y2: y2 + m, lados: ['+z', '+y', '-x', '+x'] },
    { x1: x1 - m, x2: x2 + m, y1: y1 - m, y2: y1, lados: ['+z', '-y', '-x', '+x'] },
    { x1: x1 - m, x2: x1, y1, y2, lados: ['+z', '-x'] },
    { x1: x2, x2: x2 + m, y1, y2, lados: ['+z', '+x'] },
  ];
  return tiras.map((t) => bloco(base, { x1: t.x1, x2: t.x2, y1: t.y1, y2: t.y2, z1: z - profundidade, z2: z }, t.lados)).filter(Boolean);
}

/** Octaedro (a copa da árvore, o arbusto): convexo, desenha sem se cruzar. */
function octaedro(o, [cx, cy, cz], rx, rz) {
  const T = [cx, cy, cz + rz];
  const B = [cx, cy, cz - rz];
  const anel = [[cx + rx, cy, cz], [cx, cy + rx, cz], [cx - rx, cy, cz], [cx, cy - rx, cz]];
  const faces = [];
  for (let k = 0; k < 4; k += 1) {
    const a = anel[k];
    const b = anel[(k + 1) % 4];
    const meio = [(a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0];
    faces.push(poligono([a, b, T], [meio[0], meio[1], 1]));
    faces.push(poligono([a, b, B], [meio[0], meio[1], -1]));
  }
  return peca({ ...o, faces });
}

/** Árvore: tronco e copa. */
export function arvore(o, { x, y, altura = 450, copa = 180, z = CHAO }) {
  const t = 14;
  return [
    bloco({ tipo: 'arvore', camada: 'paisagismo', material: 'tronco', ...o }, { x1: x - t / 2, x2: x + t / 2, y1: y - t / 2, y2: y + t / 2, z1: z, z2: z + altura - copa * 0.9 }),
    octaedro({ tipo: 'arvore', camada: 'paisagismo', material: 'folha', nivel: 1, ...o }, [x, y, z + altura - copa * 0.75], copa / 2, copa * 0.75),
  ].filter(Boolean);
}

/** Arbusto: uma copa baixa. */
export function arbusto(o, { x, y, tamanho = 80, z = CHAO }) {
  return [octaedro({ tipo: 'arbusto', camada: 'paisagismo', material: 'folha', ...o }, [x, y, z + tamanho / 2], tamanho / 2, tamanho / 2)].filter(Boolean);
}

/** Gramado: um retângulo verde no chão. */
export function gramado(o, { x1, x2, y1, y2, z = CHAO }) {
  return [bloco({ tipo: 'gramado', camada: 'paisagismo', material: 'gramado', contorno: false, ...o }, { x1, x2, y1, y2, z1: z, z2: z + 1 }, ['+z'])].filter(Boolean);
}

/** Deck de madeira (um estrado baixo). */
export function deck(o, { x1, x2, y1, y2, z = CHAO, altura = 15 }) {
  return [bloco({ tipo: 'deck', camada: 'paisagismo', material: 'deck', ...o }, { x1, x2, y1, y2, z1: z, z2: z + altura })].filter(Boolean);
}

/**
 * Piscina enterrada: a borda em volta, as paredes de dentro (viradas para dentro) e a água.
 * x1..y2: o espelho d'água; profundidade em cm.
 */
export function piscina(o, { x1, x2, y1, y2, profundidade = 140, borda = 40, z = CHAO }) {
  const base = { tipo: 'piscina', camada: 'paisagismo', ...o };
  const pecas = [];
  const zb = z + 5;
  for (const c of [
    { x1: x1 - borda, x2: x2 + borda, y1: y2, y2: y2 + borda }, { x1: x1 - borda, x2: x2 + borda, y1: y1 - borda, y2: y1 },
    { x1: x1 - borda, x2: x1, y1, y2 }, { x1: x2, x2: x2 + borda, y1, y2 },
  ]) pecas.push(bloco({ ...base, material: 'concreto' }, { ...c, z1: z, z2: zb }));
  const zf = z - profundidade;
  const agua = z - 15;
  pecas.push(peca({ ...base, material: 'piscina-parede', cor: '#9fd3e6', faces: [poligono([[x1, y1, zf], [x2, y1, zf], [x2, y1, z], [x1, y1, z]], [0, 1, 0])] }));
  pecas.push(peca({ ...base, material: 'piscina-parede', cor: '#9fd3e6', faces: [poligono([[x1, y2, zf], [x2, y2, zf], [x2, y2, z], [x1, y2, z]], [0, -1, 0])] }));
  pecas.push(peca({ ...base, material: 'piscina-parede', cor: '#8cc6db', faces: [poligono([[x1, y1, zf], [x1, y2, zf], [x1, y2, z], [x1, y1, z]], [1, 0, 0])] }));
  pecas.push(peca({ ...base, material: 'piscina-parede', cor: '#8cc6db', faces: [poligono([[x2, y1, zf], [x2, y2, zf], [x2, y2, z], [x2, y1, z]], [-1, 0, 0])] }));
  pecas.push(bloco({ ...base, tipo: 'agua', material: 'agua', nivel: 1, opacidade: 0.85, contorno: false }, { x1, x2, y1, y2, z1: agua, z2: agua }, ['+z']));
  return pecas.filter(Boolean);
}

/** Escada reta: `degraus` blocos de x1..x2 (largura) subindo em y, de y1 para y2 (ou o contrário com desce: true). */
export function escada(o, { x1, x2, y1, y2, z = 0, altura, degraus, eixo = 'y', sobeParaMais = true }) {
  const N = Math.max(2, Math.round(degraus || altura / 18));
  const pecas = [];
  const [a1, a2] = eixo === 'y' ? [y1, y2] : [x1, x2];
  const corrida = a2 - a1;
  for (let k = 0; k < N; k += 1) {
    const d1 = a1 + (corrida * k) / N;
    const d2 = a1 + (corrida * (k + 1)) / N;
    const [b1, b2] = sobeParaMais ? [d1, d2] : [a2 - (d2 - a1), a2 - (d1 - a1)];
    const alto = z + (altura * (k + 1)) / N;
    const c = eixo === 'y' ? { x1, x2, y1: b1, y2: b2, z1: z, z2: alto } : { x1: b1, x2: b2, y1, y2, z1: z, z2: alto };
    pecas.push(bloco({ tipo: 'degrau', material: 'degrau', ...o }, { x1: arred(c.x1, 1), x2: arred(c.x2, 1), y1: arred(c.y1, 1), y2: arred(c.y2, 1), z1: c.z1, z2: arred(c.z2, 1) }));
  }
  return pecas.filter(Boolean);
}

/** Muro com portão: o muro (blocos) e o portão (um painel no vão). */
export function muro(o, { eixo = 'x', a1, a2, t1, t2, altura = 200, z = CHAO, portao = null }) {
  const vaos = portao ? [{ a1: portao.a1, a2: portao.a2, z1: z, z2: z + (portao.altura || altura) }] : [];
  const pecas = parede({ tipo: 'muro', material: 'muro', ...o }, { eixo, a1, a2, t1, t2, z1: z, z2: z + altura, vaos });
  if (portao) {
    const meio = (t1 + t2) / 2;
    const c = eixo === 'x'
      ? { x1: portao.a1, x2: portao.a2, y1: meio - 2, y2: meio + 2, z1: z, z2: z + (portao.altura || altura) }
      : { x1: meio - 2, x2: meio + 2, y1: portao.a1, y2: portao.a2, z1: z, z2: z + (portao.altura || altura) };
    pecas.push(bloco({ tipo: 'portao', material: 'portao', ...o }, c));
  }
  return pecas.filter(Boolean);
}

// ───────────────────────── a cena ─────────────────────────

/**
 * Fecha a cena: numera as peças (o número desempata a ordem do desenho), a caixa de tudo e as camadas presentes.
 * O formato é o que js/nucleo/planta-3d.js (`cena`) desenha.
 */
export function montarCena(pecas, extra = {}) {
  const lista = pecas.filter(Boolean).map((p, i) => ({ ...p, i, id: `${p.camada}-${p.tipo}-${i}` }));
  const caixa = { x1: Infinity, x2: -Infinity, y1: Infinity, y2: -Infinity, z1: Infinity, z2: -Infinity };
  for (const p of lista) {
    caixa.x1 = Math.min(caixa.x1, p.caixa.x1); caixa.x2 = Math.max(caixa.x2, p.caixa.x2);
    caixa.y1 = Math.min(caixa.y1, p.caixa.y1); caixa.y2 = Math.max(caixa.y2, p.caixa.y2);
    caixa.z1 = Math.min(caixa.z1, p.caixa.z1); caixa.z2 = Math.max(caixa.z2, p.caixa.z2);
  }
  return {
    pecas: lista,
    rotulos: Array.isArray(extra.rotulos) ? extra.rotulos : [],
    caixa: lista.length ? caixa : null,
    camadas: CAMADAS.filter((c) => lista.some((p) => p.camada === c)),
  };
}

/**
 * Só as camadas pedidas (as outras peças saem). A caixa é a das peças que ficam.
 * @param {object} c a cena
 * @param {string[]|Set<string>} camadas
 */
export function filtrarCamadas(c, camadas) {
  const ligadas = new Set(camadas || CAMADAS);
  const m = montarCena(c.pecas.filter((p) => ligadas.has(p.camada)), { rotulos: c.rotulos });
  return { ...c, ...m, camadasDaReceita: c.camadasPossiveis || c.camadas };
}

/**
 * Corte (para as vistas de projeto da parte 3): tira as peças cujo centro fica do lado de fora do plano.
 * @param {object} c a cena
 * @param {{eixo: 'x'|'y'|'z', valor: number, manter?: 'menos'|'mais'}} plano
 */
export function cortar(c, { eixo = 'y', valor = 0, manter = 'menos' } = {}) {
  const [a, b] = { x: ['x1', 'x2'], y: ['y1', 'y2'], z: ['z1', 'z2'] }[eixo] || ['y1', 'y2'];
  const fica = (p) => {
    const centro = (p.caixa[a] + p.caixa[b]) / 2;
    return manter === 'mais' ? centro >= valor : centro <= valor;
  };
  const m = montarCena(c.pecas.filter(fica), { rotulos: [] });
  return { ...c, ...m };
}

/** Quantas peças de cada tipo (para conferir). */
export function contarPecas(c, camada = null) {
  const conta = {};
  for (const p of (c && c.pecas) || []) {
    if (camada && p.camada !== camada) continue;
    conta[p.tipo] = (conta[p.tipo] || 0) + 1;
  }
  return conta;
}

// ───────────────────────── o modelo e o orçamento ─────────────────────────

function modeloDoTipo(tipo, opcoes) {
  if (opcoes.modelo && opcoes.modelo.tipo === tipo) return opcoes.modelo;
  const lista = opcoes.bases && Array.isArray(opcoes.bases.modelos) ? opcoes.bases.modelos : [];
  return lista.find((m) => m && m.tipo === tipo) || null;
}

/** As variáveis do modelo (campos completados e derivados), pelas mesmas regras do orçamento. */
function variaveis(completos, modelo) {
  const v = { ...completos };
  for (const [nome, regra] of Object.entries((modelo && modelo.derivados) || {})) {
    try {
      v[nome] = calcular(regra, v);
    } catch {
      v[nome] = 0;
    }
  }
  return v;
}

/** O orçamento da obra: o que veio (a planilha da obra) ou a estimativa do app com os mesmos parâmetros. */
function orcamentoDe(tipo, completos, opcoes) {
  if (opcoes.orcamento && (Array.isArray(opcoes.orcamento.itens) || Array.isArray(opcoes.orcamento.etapas))) return opcoes.orcamento;
  const b = opcoes.bases;
  if (!b || !Array.isArray(b.modelos) || !b.composicoes) return null;
  let n = 0;
  try {
    const est = estimar({ ...completos, tipo }, { modelos: b.modelos, composicoes: b.composicoes, novoId: () => `e3d${(n += 1)}`, hoje: '2026-01-05', obra: 'obra-3d' });
    return { itens: est.itens, etapas: est.etapas, locais: est.locais };
  } catch {
    return null;
  }
}

/** O que o app supôs, em frases ("Altura livre: 5 m (o comum, do modelo)"). */
function presumidosDoModelo(modelo, completos, presumido, campos) {
  const saida = [];
  for (const campo of campos) {
    if (!presumido.includes(campo)) continue;
    const def = (modelo.campos || []).find((c) => c.campo === campo);
    if (!def || completos[campo] === undefined) continue;
    const v = completos[campo];
    // campo de escolha por número ("Telha (1 policarbonato, 2 telha metálica)"): o nome da escolha
    let rotulo = String(def.rotulo);
    let valor = typeof v === 'boolean' ? (v ? 'sim' : 'não') : `${textoDoNumero(v)}${def.unidade ? ` ${def.unidade}` : ''}`;
    const escolhas = /^(.*?)\s*\(((?:\d+\s+[^,()]+,?\s*)+)\)\s*$/.exec(rotulo);
    if (escolhas && typeof v === 'number') {
      const nomes = Object.fromEntries(escolhas[2].split(',').map((x) => x.trim().match(/^(\d+)\s+(.+)$/)).filter(Boolean).map((m) => [Number(m[1]), m[2]]));
      if (nomes[v]) {
        rotulo = escolhas[1];
        valor = nomes[v];
      }
    }
    saida.push(`${rotulo}: ${valor} (o comum, do modelo)`);
  }
  return saida;
}

function linha(grupo, rotulo, valor) {
  return { grupo, rotulo, valor };
}

// ───────────────────────── casa (térrea, sobrado, chalé, ampliação, garagem, área gourmet) ─────────────────────────

const TIPOS_DE_CASA = Object.freeze(['casa-terrea', 'sobrado', 'chale', 'ampliacao', 'garagem', 'area-gourmet']);

/** O telhado da casa pelas respostas de "Detalhar a obra" (pergunta casa-telhado); sem resposta, duas águas cerâmica. */
export function telhadoDaCasa(parametros, tipo) {
  const respostas = parametros && parametros.detalhes && parametros.detalhes.respostas;
  const r = respostas && typeof respostas === 'object' ? respostas['casa-telhado'] : null;
  const pedido = parametros && typeof parametros.formaDoTelhado === 'string' ? parametros.formaDoTelhado : null;
  const formas = ['duas-aguas', 'uma-agua', 'quatro-aguas', 'laje-plana'];
  let forma = formas.includes(pedido) ? pedido : (tipo === 'chale' ? 'duas-aguas' : 'duas-aguas');
  let telha = 'ceramica';
  let laje = false;
  let presumido = true;
  if (typeof r === 'string' && r !== 'pulou') {
    presumido = false;
    if (r === 'laje-impermeabilizada') { forma = 'laje-plana'; laje = true; } else if (r === 'laje-telhado') laje = true;
    else if (Object.hasOwn(TELHAS, r)) telha = r;
  }
  let inclinacao = TELHAS[telha].inclinacao;
  if (tipo === 'chale') inclinacao = 1; // o chalé tem o telhado bem em pé
  return { forma, telha, laje, inclinacao, presumido };
}

/** A casa como um retângulo, sem planta escolhida (a área dividida pelos pavimentos). */
export function opcaoRetangular(tipo, completos) {
  const pavs = tipo === 'sobrado' ? Math.max(2, Math.min(4, Math.round(numero(completos.pavimentos, 2)))) : 1;
  const area = Math.max(8, numero(completos.area, 60));
  const porPav = area / pavs;
  let W = numero(completos.construcaoLargura) * 100;
  let L = numero(completos.construcaoComprimento) * 100;
  if (!(W > 0 && L > 0)) {
    W = Math.max(300, Math.round((Math.sqrt(porPav / 1.3) * 100) / 5) * 5);
    L = Math.max(300, Math.round((porPav * 1e4) / W / 5) * 5);
  }
  W = Math.round(W);
  L = Math.round(L);
  const pe = Math.round(Math.min(600, Math.max(220, numero(completos.peDireito, 2.8) * 100)));
  const t = 15;
  const paredes = [
    { id: 'frente', x1: 0, y1: L - t, x2: W, y2: L, espessura: t, externa: true, orientacao: 'h', lado: 'frente' },
    { id: 'fundo', x1: 0, y1: 0, x2: W, y2: t, espessura: t, externa: true, orientacao: 'h', lado: 'fundo' },
    { id: 'esquerda', x1: 0, y1: t, x2: t, y2: L - t, espessura: t, externa: true, orientacao: 'v', lado: 'esquerda' },
    { id: 'direita', x1: W - t, y1: t, x2: W, y2: L - t, espessura: t, externa: true, orientacao: 'v', lado: 'direita' },
  ];
  // janelas de 120 cm espalhadas num trecho [a, b] do eixo, longe dos vãos que já existem
  const janelasEm = (parede, a, b, quantas, largura = 120) => {
    const out = [];
    const passo = (b - a) / quantas;
    for (let k = 0; k < quantas; k += 1) {
      const c = Math.round(a + passo * (k + 0.5));
      const p1 = c - largura / 2;
      const p2 = c + largura / 2;
      const w = paredes[parede];
      const ret = w.orientacao === 'h' ? { x1: p1, x2: p2, y1: w.y1, y2: w.y2 } : { x1: w.x1, x2: w.x2, y1: p1, y2: p2 };
      out.push({ id: `janela-${parede}-${k}`, parede, peitoril: 100, altura: 120, largura, orientacao: w.orientacao, ...ret, x: ret.x1, y: ret.y1 });
    }
    return out;
  };
  const pavimentos = [];
  for (let k = 0; k < pavs; k += 1) {
    const portas = [];
    const janelas = [];
    if (k === 0) {
      const px = Math.round(W * 0.3);
      portas.push({ id: 'porta-frente', tipo: 'porta', altura: 210, largura: 90, entre: ['casa', 'fora'], principal: true, parede: 0, orientacao: 'h', x1: px - 45, x2: px + 45, y1: L - t, y2: L, x: px - 45, y: L - t });
      if (W >= 400) {
        const bx = Math.round(W * 0.72);
        portas.push({ id: 'porta-fundo', tipo: 'porta', altura: 210, largura: 80, entre: ['casa', 'fora'], parede: 1, orientacao: 'h', x1: bx - 40, x2: bx + 40, y1: 0, y2: t, x: bx - 40, y: 0 });
      }
      if (W - 0.3 * W - 45 > 200) janelas.push(...janelasEm(0, Math.round(W * 0.3) + 60, W - t, 1));
      janelas.push(...janelasEm(1, t, Math.round(W * 0.55), 1, 100));
    } else {
      janelas.push(...janelasEm(0, t, W - t, Math.max(1, Math.floor(W / 350))));
      janelas.push(...janelasEm(1, t, W - t, Math.max(1, Math.floor(W / 450)), 100));
    }
    const lados = Math.max(1, Math.floor((L - 2 * t) / 380));
    janelas.push(...janelasEm(2, t, L - t, lados));
    janelas.push(...janelasEm(3, t, L - t, lados));
    pavimentos.push({
      nome: k === 0 ? 'Térreo' : `Superior ${k}`,
      largura: W,
      comprimento: L,
      comodos: [{ id: 'casa', tipo: 'sala', nome: '', zona: 'social', x: t, y: t, largura: W - 2 * t, comprimento: L - 2 * t, area: arred(porPav, 1) }],
      paredes,
      portas,
      janelas,
    });
  }
  return { id: 'R', nome: 'Retângulo', largura: W, comprimento: L, peDireito: pe, pavimentos, retangulo: true };
}

/**
 * Onde vão os pilares de um pavimento: nas quinas e nos encontros das paredes de fora, e mais um onde o vão passaria
 * de 4,5 m (no encontro de parede, quando tem um no meio). O pilar nunca cai num vão de porta ou janela.
 * @returns {{pilares: Array<{parede: number, a1: number, a2: number, caixa: object}>, maiorVao: number}}
 */
export function pilaresDoPavimento(eixos, { comprimento = 30, vaoMaximo = 450 } = {}) {
  const hp = Math.max(14, Math.round(comprimento));
  const pilares = [];
  let maiorVao = 0;
  for (const w of eixos) {
    const encontros = eixos
      .filter((o) => o.horizontal !== w.horizontal)
      .filter((o) => Math.abs(o.a1 - w.t2) <= 1 || Math.abs(o.a2 - w.t1) <= 1)
      .map((o) => (o.t1 + o.t2) / 2)
      .filter((c) => c > w.a1 + hp / 2 && c < w.a2 - hp / 2)
      .sort((a, b) => a - b);
    const pontos = [];
    if (w.externa) {
      if (w.inicioLivre) pontos.push(w.a1 + hp / 2);
      if (w.fimLivre) pontos.push(w.a2 - hp / 2);
      pontos.push(...encontros);
    }
    // apoios: os pilares e as pontas (a ponta encostada apoia na outra parede)
    const apoios = () => [...new Set([w.a1, w.a2, ...pontos])].sort((a, b) => a - b);
    for (let volta = 0; volta < 40; volta += 1) {
      const ap = apoios();
      let pior = null;
      for (let k = 0; k + 1 < ap.length; k += 1) {
        const vao = ap[k + 1] - ap[k];
        if (vao > vaoMaximo && (!pior || vao > pior.vao)) pior = { a: ap[k], b: ap[k + 1], vao };
      }
      if (!pior) break;
      const meio = (pior.a + pior.b) / 2;
      const dentro = encontros.filter((c) => c > pior.a + hp && c < pior.b - hp && !pontos.includes(c));
      const escolhido = dentro.length ? dentro.reduce((m, c) => (Math.abs(c - meio) < Math.abs(m - meio) ? c : m)) : meio;
      pontos.push(arred(escolhido, 0));
    }
    // fora dos vãos de porta e janela
    const livres = [];
    for (let p of pontos.sort((a, b) => a - b)) {
      for (let tentativa = 0; tentativa < 4; tentativa += 1) {
        const bate = w.aberturas.find(([o1, o2]) => p - hp / 2 < o2 && p + hp / 2 > o1);
        if (!bate) break;
        const antes = bate[0] - hp / 2;
        const depois = bate[1] + hp / 2;
        const cabeAntes = antes - hp / 2 >= w.a1;
        const cabeDepois = depois + hp / 2 <= w.a2;
        if (cabeAntes && (!cabeDepois || p - antes <= depois - p)) p = antes;
        else if (cabeDepois) p = depois;
        else { p = null; break; }
      }
      if (p === null || w.aberturas.some(([o1, o2]) => p - hp / 2 < o2 && p + hp / 2 > o1)) continue;
      p = Math.min(w.a2 - hp / 2, Math.max(w.a1 + hp / 2, p));
      if (livres.some((q) => Math.abs(q - p) < hp + 30)) continue;
      livres.push(p);
    }
    const ap = [...new Set([w.a1, w.a2, ...livres])].sort((a, b) => a - b);
    for (let k = 0; k + 1 < ap.length; k += 1) maiorVao = Math.max(maiorVao, ap[k + 1] - ap[k]);
    for (const p of livres) {
      const a1 = Math.round(p - hp / 2);
      const a2 = a1 + hp;
      const caixa = w.horizontal ? { x1: a1, x2: a2, y1: w.t1, y2: w.t2 } : { x1: w.t1, x2: w.t2, y1: a1, y2: a2 };
      pilares.push({ parede: w.idx, a1, a2, caixa });
    }
  }
  return { pilares, maiorVao: Math.round(maiorVao) };
}

/** O maior vão de laje entre os cômodos (o menor lado do maior cômodo). */
function vaoDaLaje(opcao) {
  let vao = 0;
  for (const pav of opcao.pavimentos) {
    for (const c of pav.comodos || []) {
      const partes = Array.isArray(c.partes) && c.partes.length ? c.partes : [c];
      for (const p of partes) {
        const w = numero(p.largura ?? (numero(p.x2) - numero(p.x1)));
        const l = numero(p.comprimento ?? (numero(p.y2) - numero(p.y1)));
        if (w > 0 && l > 0) vao = Math.max(vao, Math.min(w, l));
      }
    }
  }
  return Math.round(vao);
}

function receitaCasa(tipo, completos, ctx) {
  const { modelo, presumido, opcoes } = ctx;
  const presumidos = [];
  let opcao = opcoes.opcao && validarOpcao(opcoes.opcao) ? opcoes.opcao : null;
  if (!opcao) {
    opcao = opcaoRetangular(tipo, completos);
    presumidos.push(`Sem planta escolhida: a obra aparece como um retângulo de ${textoDoNumero(opcao.largura / 100)} × ${textoDoNumero(opcao.comprimento / 100)} m, pela área.`);
  }
  presumidos.push(...presumidosDoModelo(modelo, completos, presumido, ['peDireito', 'pavimentos']));
  const camadas = new Set(opcoes.camadas || CAMADAS);
  const comEstrutura = camadas.has('estrutura');
  const pavs = opcao.pavimentos;
  const todos = pavs.map((_, i) => i);
  let visiveis = Array.isArray(opcoes.pavimentos) ? opcoes.pavimentos.filter((i) => Number.isInteger(i) && i >= 0 && i < pavs.length) : todos;
  if (!visiveis.length) visiveis = todos;
  const topo = pavs.length - 1;
  const comTopo = visiveis.includes(topo);
  const ref = REFERENCIAS_3D;
  const pe = Math.min(1500, Math.max(200, Math.round(numero(opcao.peDireito, 280))));
  const andar = pe + ref.laje;
  const W = numero(opcao.largura);
  const L = numero(opcao.comprimento);

  // ── estrutura sugerida (para estudo)
  const eixos = eixosDasParedes(opcao);
  const contagem = pilaresDoPavimento(eixos[0], { comprimento: 30 });
  const areaPav = (W * L) / 1e4;
  const areaDeInfluencia = areaPav / Math.max(1, contagem.pilares.length);
  const carga = cargaNoPilar(areaDeInfluencia, pavs.length);
  const pilar = sugerirPilar(carga);
  const porPavimento = eixos.map((e) => pilaresDoPavimento(e, { comprimento: pilar.h }));
  const maiorVao = Math.max(...porPavimento.map((p) => p.maiorVao), 0);
  const viga = sugerirViga(maiorVao);
  const baldrame = { altura: Math.max(VALORES_DE_ESTUDO.baldrameCm, viga.minima) };
  const sapata = sugerirSapata(carga, pilar);
  const laje = sugerirLaje(opcao.retangulo ? Math.min(W, L, 450) : (vaoDaLaje(opcao) || Math.min(W, L)));
  const telha = telhadoDaCasa(completos, tipo);
  if (telha.presumido) presumidos.push('Telhado: duas águas com telha cerâmica (o comum).');

  const pecas = [];
  const cortes = comEstrutura ? {
    viga: viga.altura,
    pilares: porPavimento.flatMap((p, k) => p.pilares.map((x) => ({ pavimento: k, parede: x.parede, a1: x.a1, a2: x.a2 }))),
  } : null;
  const m = maquete(opcao, { pavimentos: visiveis, ...(cortes ? { cortes } : {}) });
  // as faces de parede que olham para fora ganham `fachada: true` (o 3D novo põe o revestimento de fora nelas)
  for (const p of marcarFachada(m.pecas, opcao)) pecas.push({ ...p, camada: 'arquitetura', nivel: 0 });
  // estilo do desenho (dados/estilos.json, parametros3d): muda só o desenho, nunca as contas
  const estilo = normalizarParametros3d(opcoes.estilo);
  if (estilo) presumidos.push(fraseDoEstilo(typeof opcoes.nomeDoEstilo === 'string' ? opcoes.nomeDoEstilo : 'escolhido', estilo));

  if (comEstrutura) {
    const est = { camada: 'estrutura', material: 'concreto' };
    for (const k of visiveis) {
      const base = k * andar;
      for (const w of eixos[k]) {
        const c = w.horizontal ? { x1: w.a1, x2: w.a2, y1: w.t1, y2: w.t2 } : { x1: w.t1, x2: w.t2, y1: w.a1, y2: w.a2 };
        pecas.push(bloco({ ...est, tipo: 'viga', pavimento: k }, { ...c, z1: base + pe - viga.altura, z2: base + pe }));
        if (k === 0) pecas.push(bloco({ ...est, tipo: 'baldrame', material: 'concreto-fundacao', pavimento: 0 }, { ...c, z1: -baldrame.altura, z2: 0 }));
      }
      for (const x of porPavimento[k].pilares) {
        pecas.push(bloco({ ...est, tipo: 'pilar', pavimento: k }, { ...x.caixa, z1: base, z2: base + pe - viga.altura }));
        if (k === 0) {
          const zs = -100;
          pecas.push(bloco({ ...est, tipo: 'pilar', material: 'concreto-fundacao', pavimento: 0 }, { ...x.caixa, z1: zs, z2: -baldrame.altura }));
          const cx = (x.caixa.x1 + x.caixa.x2) / 2;
          const cy = (x.caixa.y1 + x.caixa.y2) / 2;
          const s = sapata.lado / 2;
          pecas.push(bloco({ ...est, tipo: 'sapata', material: 'concreto-fundacao', pavimento: 0 }, { x1: cx - s, x2: cx + s, y1: cy - s, y2: cy + s, z1: zs - sapata.altura, z2: zs }));
        }
      }
    }
  }

  // ── telhado (só com o pavimento de cima à mostra)
  let areaDoTelhado = null;
  if (comTopo) {
    const pt = pavs[topo];
    const Wt = numero(pt.largura) || W;
    const Lt = numero(pt.comprimento) || L;
    let z0 = topo * andar + pe;
    // sem estilo, `te` é o telhado da obra (o mesmo desenho de antes)
    const te = telhadoComEstilo(telha, estilo, { beiralPadrao: tipo === 'chale' ? 40 : 60 });
    if (te.laje && te.forma !== 'laje-plana') {
      pecas.push(bloco({ tipo: 'laje', camada: 'cobertura', material: 'laje' }, { x1: 0, x2: Wt, y1: 0, y2: Lt, z1: z0, z2: z0 + laje.espessura }));
      z0 += laje.espessura;
    }
    const t = telhado(
      { tipo: te.forma === 'laje-plana' ? 'laje' : 'telhado', camada: 'cobertura', material: te.forma === 'laje-plana' ? 'laje' : (te.material || TELHAS[telha.telha].material), ...(te.cor && te.forma !== 'laje-plana' ? { cor: te.cor } : {}) },
      {
        forma: te.forma, x1: 0, x2: Wt, y1: 0, y2: Lt, z: z0, inclinacao: te.inclinacao, beiral: te.beiral,
        oitao: { material: 'parede', cor: null }, espessura: laje.espessura, testeira: te.beiral > 0 ? 8 : 0,
      },
    );
    pecas.push(...t.pecas);
    // platibanda do estilo (a mureta em volta, que esconde o telhado escondido)
    if (te.platibanda > 0 && te.forma !== 'laje-plana') {
      const sobe = te.escondido ? Math.max(te.platibanda, Math.min(Wt, Lt) * te.inclinacao + 30) : te.platibanda;
      const e = 15;
      for (const c of [
        { x1: 0, x2: Wt, y1: 0, y2: e }, { x1: 0, x2: Wt, y1: Lt - e, y2: Lt },
        { x1: 0, x2: e, y1: e, y2: Lt - e }, { x1: Wt - e, x2: Wt, y1: e, y2: Lt - e },
      ]) pecas.push(bloco({ tipo: 'platibanda', camada: 'cobertura', material: 'parede', cor: null, nivel: 3 }, { ...c, z1: z0, z2: z0 + Math.round(sobe) }));
    }
    areaDoTelhado = t.areaM2;
  }
  // ── churrasqueira e fogão a lenha (no térreo; a chaminé passa pelo telhado ou sobe por fora no sobrado)
  const quaisFogos = fogosDaObra(tipo, completos);
  let fogos = [];
  if (quaisFogos.length && visiveis.includes(0)) {
    const postos = posicionarFogos(opcao, quaisFogos);
    const facesDoTelhado = comTopo ? pecas.filter((p) => p.camada === 'cobertura').flatMap((p) => p.faces) : [];
    const r = pecasDosFogos(postos, { pe, topoDasParedes: topo * andar + pe, faces: facesDoTelhado });
    pecas.push(...r.pecas);
    fogos = r.fogos;
    presumidos.push(...frasesDosFogos(postos, quaisFogos));
  }
  // ── paisagismo: o lote com gramado, árvores, caminho, muro com portão e o lazer da casa (só com o térreo à mostra)
  let jardim = null;
  if (visiveis.includes(0) && camadas.has('paisagismo')) {
    // a porta da frente vem da planta (a maquete não tem peça 'porta': o caminho caía sempre a 30% da largura)
    const portasDaFrente = ((opcao.pavimentos[0] || {}).portas || [])
      .filter((p) => p.tipo !== 'portao' && p.tipo !== 'vao' && Math.max(p.y1, p.y2) >= L - 25)
      .sort((a, b) => (b.principal === true) - (a.principal === true) || Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2));
    const portaDaFrente = portasDaFrente[0];
    jardim = paisagismoDaCasa({
      W, L, completos, portaX: portaDaFrente ? (portaDaFrente.x1 + portaDaFrente.x2) / 2 : W * 0.3,
      lazer: Array.isArray(opcoes.lazer) ? opcoes.lazer : [], vagas: inteiroEntre(completos.vagas, 0, 10, 0),
    });
    pecas.push(...jardim.pecas);
    presumidos.push(...jardim.presumidos);
  }
  if (visiveis.includes(0)) {
    const l = jardim ? jardim.lote : { x1: 0, x2: W, y1: 0, y2: L };
    pecas.push(...terreno({}, { ...l, margem: 150 }));
  }

  const cena = montarCena(aplicarEstilo(pecas, estilo), { rotulos: camadas.has('cobertura') && comTopo ? [] : m.rotulos });
  const orc = numerosDoOrcamento(ctx.orcamento);
  const nomeDoTelhado = telha.forma === 'laje-plana' ? 'laje plana' : `${{ 'duas-aguas': 'duas águas', 'uma-agua': 'uma água', 'quatro-aguas': 'quatro águas' }[telha.forma]}, ${TELHAS[telha.telha].nome}${telha.laje ? ', com laje' : ''}`;
  const resumo = [
    linha('medidas', 'Medidas', `${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m${pavs.length > 1 ? `, ${pavs.length} pavimentos` : ''}`),
    linha('medidas', 'Pé-direito', metros(pe)),
    linha('medidas', 'Telhado', telha.forma === 'laje-plana' ? nomeDoTelhado : `${nomeDoTelhado}, inclinação ${porcento(telha.inclinacao)}`),
    ...(orc.areaDoTelhadoM2 !== null ? [linha('orcamento', 'Área do telhado (do orçamento)', `${textoDoNumero(orc.areaDoTelhadoM2, 1)} m²`)] : []),
    ...(orc.acoArmaduraKg !== null ? [linha('orcamento', 'Aço das armaduras (do orçamento)', `${textoDoNumero(orc.acoArmaduraKg, 0)} kg`)] : []),
    linha('estrutura', 'Pilares', `${porPavimento.reduce((s, p) => s + p.pilares.length, 0)} de ${pilar.b} × ${pilar.h} cm (uns ${textoDoNumero(carga, 0)} kN em cada)`),
    linha('estrutura', 'Vigas', `${pilar.b} × ${viga.altura} cm (vão maior de ${metros(maiorVao)})`),
    linha('estrutura', 'Baldrame', `${pilar.b} × ${baldrame.altura} cm`),
    linha('estrutura', 'Sapatas', `${sapata.lado} × ${sapata.lado} cm, ${sapata.altura} cm de altura`),
    linha('estrutura', 'Laje', `${laje.espessura} cm (${laje.texto})`),
    ...(jardim ? [linha('medidas', 'Paisagismo', jardim.itens.join(', '))] : []),
    ...(fogos.length ? [linha('medidas', fogos.length > 1 ? 'Churrasqueira e fogão a lenha' : fogos[0].nome, fogos.map((f) => `${f.nome.toLowerCase()} ${textoDoNumero(f.largura / 100)} × ${textoDoNumero(f.fundo / 100)} m${f.alturas.topo ? `, chaminé até ${metros(f.alturas.topo)}` : ''}`).join('; '))] : []),
  ];
  return {
    ...cena,
    titulo: modelo.nome,
    // a churrasqueira e o fogão a lenha postos (js/nucleo/churrasqueira-fogao.js), com as alturas da chaminé: os
    // desenhos do estudo leem daqui
    fogos,
    tipo,
    medidas: { largura: W, comprimento: L, peDireito: pe, pavimentos: pavs.length },
    telhado: { ...telha, areaM2: areaDoTelhado },
    estrutura: { pilar, viga, baldrame, sapata, laje, carga, maiorVao, pilares: porPavimento.map((p) => p.pilares.length) },
    temPlanta: !opcao.retangulo,
    // o lote do paisagismo (doTerreno: pelas medidas do terreno da obra; sem elas, a margem que o desenho supôs)
    lote: jardim ? { ...jardim.lote, doTerreno: jardim.lote.doTerreno === true } : null,
    // a planta e o lote para os detalhes do desenho em WebGL (acabamentos, móveis, jardim); não entra em conta nenhuma
    casa3d: {
      tipo, largura: W, comprimento: L, peDireito: pe, andar, visiveis, chao: CHAO, retangulo: Boolean(opcao.retangulo),
      pavimentos: pavs.map((pv, k) => ({
        z: k * andar,
        comodos: (pv.comodos || []).map((c) => ({ id: c.id, tipo: c.tipo, zona: c.zona, nome: c.nome, x1: c.x, x2: c.x + c.largura, y1: c.y, y2: c.y + c.comprimento })),
        portas: (pv.portas || []).map((q) => ({
          id: q.id, tipo: q.tipo, principal: q.principal === true, entre: q.entre || [], x1: q.x1, x2: q.x2, y1: q.y1, y2: q.y2,
          altura: q.altura || 210, orientacao: q.orientacao, dobradica: q.dobradica || 'inicio', abreParaDentroDe: q.abreParaDentroDe || null,
        })),
        janelas: (pv.janelas || []).map((q) => ({ x1: q.x1, x2: q.x2, y1: q.y1, y2: q.y2, peitoril: q.peitoril, altura: q.altura })),
      })),
      jardim: jardim ? jardim.mapa : null,
    },
    rotuloDaCobertura: 'telhado',
    camadasPossiveis: ['arquitetura', 'estrutura', 'cobertura', 'paisagismo', 'terreno'],
    presumidos,
    resumo,
  };
}

// ───────────────────────── churrasqueira e fogão a lenha ─────────────────────────

/** Tronco de pirâmide de base retangular (a coifa da churrasqueira): de `baixo` (z1) a `alto` (z2). */
function tronco(o, baixo, alto, z1, z2) {
  const B = [[baixo.x1, baixo.y1, z1], [baixo.x2, baixo.y1, z1], [baixo.x2, baixo.y2, z1], [baixo.x1, baixo.y2, z1]];
  const T = [[alto.x1, alto.y1, z2], [alto.x2, alto.y1, z2], [alto.x2, alto.y2, z2], [alto.x1, alto.y2, z2]];
  const centro = [(baixo.x1 + baixo.x2 + alto.x1 + alto.x2) / 4, (baixo.y1 + baixo.y2 + alto.y1 + alto.y2) / 4, (z1 + z2) / 2];
  const faces = [];
  for (let k = 0; k < 4; k += 1) {
    const j = (k + 1) % 4;
    const q = [B[k], B[j], T[j], T[k]];
    const meio = q.reduce((a, p) => soma(a, p), [0, 0, 0]).map((v) => v / 4);
    faces.push(poligono(q, sub(meio, centro)));
  }
  faces.push(poligono(T, [0, 0, 1]));
  return peca({ ...o, faces });
}

/**
 * As peças da churrasqueira e do fogão a lenha (js/nucleo/churrasqueira-fogao.js diz onde vão), no térreo.
 * O corpo, a coifa e a chaminé até o forro ficam na camada da arquitetura; a chaminé acima do telhado, na da cobertura
 * (some com "Sem telhado", junto do telhado), com nível 3 (por cima da telha, como a cumeeira).
 * @param {object[]} fogos posicionarFogos
 * @param {{pe: number, topoDasParedes: number, faces: object[]}} o faces: as do telhado (vazio sem telhado à mostra)
 * @returns {{pecas: object[], fogos: object[]}} fogos: as peças postas com as alturas da chaminé
 */
function pecasDosFogos(fogos, { pe, topoDasParedes, faces }) {
  const pecas = [];
  const saida = [];
  let atual = '';
  // cada peça leva `fogo` (o id da peça de FOGOS): os desenhos do estudo separam a chaminé do telhado por ele
  const add = (p) => { if (p) pecas.push({ ...p, fogo: atual }); };
  const arq = { camada: 'arquitetura', nivel: 0 };
  const cob = { camada: 'cobertura', nivel: 3 };
  for (const f of fogos) {
    atual = f.tipo;
    const cx = (u1, u2, v1, v2) => caixaNoFogo(f, u1, u2, v1, v2);
    const ch = f.chamine;
    const porParede = ch.por === 'parede';
    // de onde a chaminé sai do telhado e o topo (60 cm acima do telhado num raio de 3 m)
    const alt = faces && faces.length ? alturaDaChamine(faces, ch, porParede ? topoDasParedes : pe) : null;
    let zBase;
    if (f.tipo === 'churrasqueira') {
      const d = FOGOS.churrasqueira;
      add(bloco({ ...arq, tipo: 'churrasqueira', material: 'tijolo' }, { ...cx(0, f.largura, 0, f.fundo), z1: 0, z2: d.base - 4 }));
      add(bloco({ ...arq, tipo: 'bancada', material: 'granito' }, { ...cx(-3, f.largura + 3, 0, f.fundo + 5), z1: d.base - 4, z2: d.base }));
      add(bloco({ ...arq, tipo: 'braseiro', material: 'refratario' }, { ...cx(14, f.largura - 14, 0, f.fundo), z1: d.base, z2: d.base + 3 }));
      add(bloco({ ...arq, tipo: 'churrasqueira', material: 'tijolo' }, { ...cx(0, 14, 0, f.fundo), z1: d.base, z2: d.boca }));
      add(bloco({ ...arq, tipo: 'churrasqueira', material: 'tijolo' }, { ...cx(f.largura - 14, f.largura, 0, f.fundo), z1: d.base, z2: d.boca }));
      add(bloco({ ...arq, tipo: 'braseiro', material: 'refratario' }, { ...cx(14, f.largura - 14, 0, 12), z1: d.base, z2: d.boca }));
      add(bloco({ ...arq, tipo: 'grelha', material: 'ferro' }, { ...cx(16, f.largura - 16, 14, f.fundo - 6), z1: d.base + 30, z2: d.base + 32 }));
      add(bloco({ ...arq, tipo: 'churrasqueira', material: 'tijolo' }, { ...cx(0, f.largura, 0, f.fundo), z1: d.boca, z2: d.boca + 12 }));
      const l = d.chamine.lado;
      const u1 = (f.largura - l) / 2;
      add(tronco({ ...arq, tipo: 'coifa', material: 'tijolo' }, cx(0, f.largura, 0, f.fundo), cx(u1, u1 + l, 0, l), d.boca + 12, d.coifa));
      zBase = d.coifa;
      if (porParede) {
        // o duto atravessa a parede e a chaminé sobe por fora
        add(bloco({ ...arq, tipo: 'chamine', material: 'tijolo' }, { ...cx(u1, u1 + l, -f.espessuraDaParede, 0), z1: d.coifa - 45, z2: d.coifa }));
        zBase = d.coifa - 60;
      }
      const base = { x1: ch.x1, x2: ch.x2, y1: ch.y1, y2: ch.y2 };
      const ate = porParede ? Math.min(topoDasParedes, alt ? alt.saida : topoDasParedes) : Math.min(pe, alt ? alt.saida : pe);
      add(bloco({ ...arq, tipo: 'chamine', material: 'tijolo' }, { ...base, z1: zBase, z2: ate }));
      if (alt) {
        add(bloco({ ...cob, tipo: 'chamine', material: 'tijolo' }, { ...base, z1: alt.saida, z2: alt.topo }));
        add(bloco({ ...cob, tipo: 'chamine-chapeu', material: 'concreto' }, { x1: base.x1 - 6, x2: base.x2 + 6, y1: base.y1 - 6, y2: base.y2 + 6, z1: alt.topo + 12, z2: alt.topo + 18 }));
        for (const [x, y] of [[base.x1, base.y1], [base.x2 - 6, base.y1], [base.x1, base.y2 - 6], [base.x2 - 6, base.y2 - 6]]) {
          add(bloco({ ...cob, tipo: 'chamine-chapeu', material: 'tijolo' }, { x1: x, x2: x + 6, y1: y, y2: y + 6, z1: alt.topo, z2: alt.topo + 12 }));
        }
      }
    } else {
      const d = FOGOS['fogao-lenha'];
      add(bloco({ ...arq, tipo: 'fogao-lenha', material: 'reboco-fogao' }, { ...cx(0, f.largura, 0, f.fundo), z1: 0, z2: d.altura - 3 }));
      add(bloco({ ...arq, tipo: 'fogao-lenha', material: 'reboco-fogao' }, { ...cx(f.largura - 30, f.largura, 0, f.fundo), z1: d.altura - 3, z2: d.altura }));
      add(bloco({ ...arq, tipo: 'chapa', material: 'chapa-fogao' }, { ...cx(4, f.largura - 30, 4, f.fundo - 4), z1: d.altura - 3, z2: d.altura }));
      add(bloco({ ...arq, tipo: 'fornalha', material: 'chapa-fogao' }, { ...cx(14, 48, f.fundo, f.fundo + 2), z1: 32, z2: 58 }));
      add(bloco({ ...arq, tipo: 'fornalha', material: 'chapa-fogao' }, { ...cx(14, 48, f.fundo, f.fundo + 2), z1: 8, z2: 22 }));
      const r = ch.raio || 7.5;
      zBase = d.altura;
      if (porParede) {
        const u = f.eixo === 'x' ? ch.x - f.inicio : ch.y - f.inicio;
        const dentro = pontoNoFogo(f, u, 14);
        const fora = [ch.x, ch.y];
        add(cilindro({ ...arq, tipo: 'chamine', material: 'tubo-chamine' }, { x: dentro[0], y: dentro[1], raio: r, z1: d.altura, z2: 150 }));
        add(barra({ ...arq, tipo: 'chamine', material: 'tubo-chamine' }, [dentro[0], dentro[1], 150], [fora[0], fora[1], 150], 2 * r));
        zBase = 150 - r;
      }
      const ate = porParede ? Math.min(topoDasParedes, alt ? alt.saida : topoDasParedes) : Math.min(pe, alt ? alt.saida : pe);
      add(cilindro({ ...arq, tipo: 'chamine', material: 'tubo-chamine' }, { x: ch.x, y: ch.y, raio: r, z1: zBase, z2: ate, lados: 10 }));
      if (alt) {
        add(cilindro({ ...cob, tipo: 'chamine', material: 'tubo-chamine' }, { x: ch.x, y: ch.y, raio: r, z1: alt.saida, z2: alt.topo, lados: 10 }));
        add(cilindro({ ...cob, tipo: 'chamine-chapeu', material: 'tubo-chamine' }, { x: ch.x, y: ch.y, raio: r * 2, z1: alt.topo + 8, z2: alt.topo + 11, lados: 10 }));
      }
    }
    saida.push({ ...f, alturas: { base: zBase, saida: alt ? alt.saida : null, topo: alt ? alt.topo : null } });
  }
  return { pecas, fogos: saida };
}

/** A frase do presumido: onde o app pôs cada peça. */
function frasesDosFogos(fogos, quais) {
  const lado = { fundo: 'do fundo', frente: 'da frente', esquerda: 'da esquerda', direita: 'da direita' };
  const frases = fogos.map((f) => `${f.nome}: ${f.nomeDoComodo ? `${f.nomeDoComodo.toLowerCase().startsWith('cozinha') || f.nomeDoComodo.toLowerCase().startsWith('área') || f.nomeDoComodo.toLowerCase().startsWith('varanda') ? 'na' : 'em'} ${f.nomeDoComodo}, ` : ''}encostad${f.tipo === 'churrasqueira' ? 'a' : 'o'} na parede ${lado[f.lado] || ''}${f.externa ? ' (de fora)' : ''}, com a chaminé ${f.chamine.por === 'parede' ? 'saindo pela parede e subindo por fora' : 'passando pelo telhado'} (o lugar comum: confira com quem projeta).`);
  for (const nome of fogosQueNaoCouberam(quais, fogos)) frases.push(`${nome}: não coube encostado numa parede de fora desta planta; ele está no orçamento.`);
  return frases;
}

// ───────────────────────── metal: galpão ─────────────────────────

/** A tesoura (trapezoidal, banzo de cima na inclinação do telhado) num plano y. */
function tesoura(o, { W, y, zBase, ponta, inclinacao, x0 = 0, secao = 8 }) {
  const pecas = [];
  const topoZ = (x) => zBase + ponta + Math.min(x - x0, x0 + W - x) * inclinacao;
  const paineis = Math.max(4, 2 * Math.ceil(W / 300));
  const xs = Array.from({ length: paineis + 1 }, (_, k) => x0 + (W * k) / paineis);
  const zb = zBase + secao / 2;
  const add = (p) => { if (p) pecas.push(p); };
  const m = x0 + W / 2;
  add(barra(o, [x0, y, topoZ(x0)], [m, y, topoZ(m)], secao));
  add(barra(o, [m, y, topoZ(m)], [x0 + W, y, topoZ(x0 + W)], secao));
  add(barra(o, [xs[0], y, zb], [xs[paineis], y, zb], secao));
  for (let k = 1; k < paineis; k += 1) add(barra(o, [xs[k], y, zb + secao / 2], [xs[k], y, topoZ(xs[k]) - secao / 2], secao * 0.7));
  for (let k = 0; k < paineis; k += 1) {
    const meioPainel = (xs[k] + xs[k + 1]) / 2;
    const [a, b] = meioPainel < m ? [xs[k], xs[k + 1]] : [xs[k + 1], xs[k]];
    add(barra(o, [a, y, topoZ(a) - secao / 2], [b, y, zb + secao / 2], secao * 0.6));
  }
  return pecas;
}

/** Eixos (posições em y) a cada ~5 m: o número vem do orçamento (os locais "Eixo N") ou da regra do modelo. */
function posicoesDosEixos(L, n) {
  const k = Math.max(2, Math.round(n));
  return Array.from({ length: k }, (_, i) => Math.round((L * i) / (k - 1)));
}

function receitaGalpao(tipo, completos, ctx) {
  const { modelo, presumido, opcoes } = ctx;
  const v = variaveis(completos, modelo);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['peDireito']);
  if (!(numero(completos.largura) > 0 && numero(completos.comprimento) > 0)) {
    presumidos.push(`Largura e comprimento pela área: ${textoDoNumero(v.larguraG)} × ${textoDoNumero(v.comprimentoG)} m (o galpão comum é 2,5 vezes mais comprido que largo).`);
  }
  const W = Math.round(numero(v.larguraG, 10) * 100);
  const L = Math.round(numero(v.comprimentoG, 20) * 100);
  const pd = Math.round(numero(completos.peDireito, 5) * 100);
  const camadas = new Set(opcoes.camadas || CAMADAS);
  const orcamento = ctx.orcamento;
  const eixosDoOrcamento = orcamento && Array.isArray(orcamento.locais) ? orcamento.locais.filter((l) => l && l.tipo === 'eixo').length : 0;
  const nEixos = eixosDoOrcamento || numero(v.eixos, 2);
  const ys = posicoesDosEixos(L, nEixos);
  const telhaId = 'metalica';
  const T = TELHAS[telhaId];
  const tes = sugerirTesoura(W, T.inclinacao);
  const perfil = perfilDoVao(W / 100);
  const pil = perfil.pilarCm;
  const sec = 8;
  const ht = 15; // altura da terça
  const zTesoura = pd; // o banzo de baixo na altura livre
  const topoZ = (x) => zTesoura + tes.ponta + Math.min(x, W - x) * T.inclinacao; // o eixo do banzo de cima
  const terc = espacamentoDasTercas(telhaId, W / 2);
  const areaDeInfluencia = ((W / 2) * (L / Math.max(1, ys.length - 1))) / 1e4;
  const cargaPilar = arred(areaDeInfluencia * VALORES_DE_ESTUDO.cargaDaCoberturaMetalicaKN, 1);
  const sapata = sugerirSapata(cargaPilar, { b: pil.b, h: pil.h });

  const pecas = [];
  // piso
  pecas.push(bloco({ tipo: 'piso', camada: 'arquitetura', material: 'piso-concreto' }, { x1: 0, x2: W, y1: 0, y2: L, z1: CHAO, z2: 0 }));
  // pilares, tesouras, sapatas
  const est = { camada: 'estrutura', material: 'aco' };
  for (const y of ys) {
    const y1 = Math.max(0, Math.min(L - pil.b, y - pil.b / 2));
    for (const [x1, x2] of [[0, pil.h], [W - pil.h, W]]) {
      pecas.push(bloco({ ...est, tipo: 'pilar' }, { x1, x2, y1, y2: y1 + pil.b, z1: 0, z2: zTesoura + tes.ponta - sec / 2 }));
      const cx = (x1 + x2) / 2;
      const cy = y1 + pil.b / 2;
      const s = sapata.lado / 2;
      pecas.push(bloco({ ...est, tipo: 'pilar', material: 'concreto-fundacao' }, { x1, x2, y1, y2: y1 + pil.b, z1: -80, z2: CHAO }));
      pecas.push(bloco({ ...est, tipo: 'sapata', material: 'concreto-fundacao' }, { x1: cx - s, x2: cx + s, y1: cy - s, y2: cy + s, z1: -80 - sapata.altura, z2: -80 }));
    }
    pecas.push(...tesoura({ ...est, tipo: 'tesoura', material: 'aco-tesoura' }, { W, y: y1 + pil.b / 2, zBase: zTesoura, ponta: tes.ponta, inclinacao: T.inclinacao, secao: sec }));
  }
  // terças (de ponta a ponta), nas duas águas
  const xsTercas = [];
  for (let k = 0; k < terc.porAgua; k += 1) {
    const x = Math.round(12 + ((W / 2 - 24) * k) / (terc.porAgua - 1));
    xsTercas.push(x, W - x);
  }
  const beiralY = 25;
  for (const x of [...new Set(xsTercas)].sort((a, b) => a - b)) {
    const z = topoZ(x) + sec / 2;
    pecas.push(bloco({ ...est, tipo: 'terca', nivel: 1 }, { x1: x - 3, x2: x + 3, y1: -beiralY, y2: L + beiralY, z1: arred(z, 1), z2: arred(z + ht, 1) }));
  }
  // contraventamento: X no telhado e nas laterais, no primeiro e no último vão
  const vaosDasPontas = ys.length >= 2 ? [[ys[0], ys[1]], [ys[ys.length - 2], ys[ys.length - 1]]] : [];
  const cv = { camada: 'estrutura', tipo: 'contraventamento', material: 'contraventamento', nivel: 1 };
  for (const [ya, yb] of vaosDasPontas) {
    const za = (x) => topoZ(x) + sec / 2 + 2;
    for (const [xa, xb] of [[0, W / 2], [W, W / 2]]) {
      pecas.push(barra(cv, [xa, ya, za(xa)], [xb, yb, za(xb)], 2.5));
      pecas.push(barra(cv, [xa, yb, za(xa)], [xb, ya, za(xb)], 2.5));
    }
    for (const x of [pil.h / 2, W - pil.h / 2]) {
      pecas.push(barra(cv, [x, ya + pil.b, 30], [x, yb - pil.b, pd - 20], 2.5));
      pecas.push(barra(cv, [x, yb - pil.b, 30], [x, ya + pil.b, pd - 20], 2.5));
    }
  }
  // telha (por cima das terças)
  const zTelha = topoZ(0) + sec / 2 + ht + 1;
  const tel = telhado(
    { tipo: 'telha', camada: 'cobertura', material: T.material },
    { forma: 'duas-aguas', x1: 0, x2: W, y1: -beiralY + 5, y2: L + beiralY - 5, z: zTelha, inclinacao: T.inclinacao, beiral: 40, cumeeira: 'y', testeira: 4 },
  );
  pecas.push(...tel.pecas);
  // fechamento lateral: bloco embaixo (2 m) e telha metálica até a altura livre; portão na frente
  const fe = { camada: 'fechamento' };
  const alturaDoBloco = Math.min(200, pd);
  const portaoL = Math.min(400, W - 200);
  const portaoA = Math.min(450, pd - 30);
  const g1 = Math.round(W / 2 - portaoL / 2);
  const g2 = g1 + portaoL;
  const vaoDoPortao = portaoL >= 200 ? [{ a1: g1, a2: g2, z1: CHAO, z2: portaoA }] : [];
  const lados = [
    { eixo: 'y', a1: -14, a2: L + 14, t1: -14, t2: 0, tm: [-4, 0] },
    { eixo: 'y', a1: -14, a2: L + 14, t1: W, t2: W + 14, tm: [W, W + 4] },
    { eixo: 'x', a1: 0, a2: W, t1: -14, t2: 0, tm: [-4, 0] },
    { eixo: 'x', a1: 0, a2: W, t1: L, t2: L + 14, tm: [L, L + 4], frente: true },
  ];
  for (const l of lados) {
    const vaos = l.frente ? vaoDoPortao : [];
    pecas.push(...parede({ ...fe, tipo: 'fechamento', material: 'bloco' }, { eixo: l.eixo, a1: l.a1, a2: l.a2, t1: l.t1, t2: l.t2, z1: CHAO, z2: alturaDoBloco, vaos }));
    const [m1, m2] = l.eixo === 'y' ? [l.a1 + 10, l.a2 - 10] : [l.a1, l.a2];
    pecas.push(...parede({ ...fe, tipo: 'fechamento', material: 'fechamento-metalico' }, { eixo: l.eixo, a1: m1, a2: m2, t1: l.tm[0], t2: l.tm[1], z1: alturaDoBloco, z2: pd, vaos }));
  }
  if (vaoDoPortao.length) pecas.push(bloco({ ...fe, tipo: 'portao', material: 'portao' }, { x1: g1, x2: g2, y1: L + 5, y2: L + 9, z1: 0, z2: portaoA }));
  pecas.push(...terreno({}, { x1: -14, x2: W + 14, y1: -14, y2: L + 14, margem: 300 }));

  const cena = montarCena(pecas);
  const orc = numerosDoOrcamento(orcamento);
  const areaM2 = numero(completos.area, (W * L) / 1e4);
  const acoKgM2 = acoDoGalpaoKgM2(W / 100, pd / 100);
  const resumo = [
    linha('medidas', 'Medidas', `${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m (${textoDoNumero(areaM2, 0)} m²)`),
    linha('medidas', 'Altura livre', metros(pd)),
    linha('medidas', 'Pórticos', `${ys.length}, a cada ${metros(L / Math.max(1, ys.length - 1))}`),
    linha('medidas', 'Telha', `${T.nome}, inclinação ${porcento(T.inclinacao)}`),
    ...(orc.acoEstruturaKg !== null ? [linha('orcamento', 'Aço da estrutura (do orçamento)', `${textoDoNumero(orc.acoEstruturaKg, 0)} kg (${textoDoNumero(orc.acoEstruturaKg / areaM2, 1)} kg/m²)`)] : []),
    ...(orc.areaDeTelhaM2 !== null ? [linha('orcamento', 'Área de telha (do orçamento)', `${textoDoNumero(orc.areaDeTelhaM2, 1)} m²`)] : []),
    ...(orc.fechamentoMetalicoM2 !== null ? [linha('orcamento', 'Fechamento de telha (do orçamento)', `${textoDoNumero(orc.fechamentoMetalicoM2, 1)} m²`)] : []),
    ...(orc.alvenariaDoFechamentoM2 !== null ? [linha('orcamento', 'Fechamento de bloco (do orçamento)', `${textoDoNumero(orc.alvenariaDoFechamentoM2, 1)} m²`)] : []),
    linha('estrutura', 'Aço por m²', `${textoDoNumero(acoKgM2, 1)} kg/m² (vão de ${metros(W)}, altura de ${metros(pd)}; a mesma regra do orçamento)`),
    linha('estrutura', 'Tesoura', `${metros(tes.meio)} de altura no meio (de vão ÷ 10 a vão ÷ 8)`),
    linha('estrutura', 'Terças', `a cada ${metros(terc.espacamento)}`),
    linha('estrutura', 'Perfis', `pilar ${perfil.pilar}; banzos ${perfil.banzo}; terças ${perfil.terca}`),
    linha('estrutura', 'Blocos de fundação', `${sapata.lado} × ${sapata.lado} cm, ${sapata.altura} cm de altura`),
    linha('estrutura', 'Contraventamento', 'em X nos vãos das pontas'),
  ];
  return {
    ...cena,
    titulo: modelo.nome,
    tipo,
    medidas: { largura: W, comprimento: L, peDireito: pd, pavimentos: 1 },
    telhado: { forma: 'duas-aguas', telha: telhaId, inclinacao: T.inclinacao, areaM2: tel.areaM2 },
    estrutura: { tesoura: tes, tercas: terc, perfil, pilares: ys.length * 2, eixos: ys.length, sapata, acoKg: orc.acoEstruturaKg, acoKgM2 },
    temPlanta: false,
    rotuloDaCobertura: 'telha',
    presumidos,
    resumo,
  };
}

// ───────────────────────── metal: cobertura metálica (serralheria) ─────────────────────────

function receitaCoberturaMetalica(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const W = Math.round(numero(completos.largura, 4) * 100);
  const L = Math.round(numero(completos.comprimento, 6) * 100);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['telha', 'calha']);
  const altura = 280;
  presumidos.push('Altura do lado baixo: 2,8 m (o comum).');
  const telhaId = numero(completos.telha, 1) === 2 ? 'metalica' : 'policarbonato';
  const T = TELHAS[telhaId];
  const i = T.inclinacao;
  // cai para a frente: o lado alto é o fundo (y = 0)
  const zDe = (y) => altura + (L - y) * i;
  const tubo = 10;
  const pecas = [bloco({ tipo: 'piso', camada: 'arquitetura', material: 'piso-concreto' }, { x1: 0, x2: W, y1: 0, y2: L, z1: CHAO, z2: 0 })];
  const est = { camada: 'estrutura', material: 'aco' };
  const nX = W > 800 ? 3 : 2; // linha de pilares no meio quando o vão passa de 8 m
  const xs = Array.from({ length: nX }, (_, k) => Math.round(((W - tubo) * k) / (nX - 1)));
  const nY = Math.max(2, Math.ceil(L / 350) + 1);
  const ys = Array.from({ length: nY }, (_, k) => Math.round(((L - tubo) * k) / (nY - 1)));
  for (const x of xs) {
    for (const y of ys) pecas.push(bloco({ ...est, tipo: 'pilar' }, { x1: x, x2: x + tubo, y1: y, y2: y + tubo, z1: 0, z2: arred(zDe(y + tubo / 2) - 15, 1) }));
    // viga ao longo de y por cima dos pilares (inclinada)
    pecas.push(barra({ ...est, tipo: 'viga' }, [x + tubo / 2, 0, zDe(0) - 7.5], [x + tubo / 2, L, zDe(L) - 7.5], 15));
  }
  const terc = espacamentoDasTercas(telhaId, L);
  for (let k = 0; k < terc.porAgua; k += 1) {
    const y = Math.round(5 + ((L - 10) * k) / (terc.porAgua - 1));
    pecas.push(barra({ ...est, tipo: 'terca', nivel: 1 }, [-15, y, zDe(y) + 3], [W + 15, y, zDe(y) + 3], 6));
  }
  const tel = telhado(
    { tipo: 'telha', camada: 'cobertura', material: T.material, ...(telhaId === 'policarbonato' ? { opacidade: 0.6 } : {}) },
    { forma: 'uma-agua', x1: -15, x2: W + 15, y1: 0, y2: L, z: altura + 6, inclinacao: i, beiral: 20, cumeeira: 'x' },
  );
  pecas.push(...tel.pecas);
  pecas.push(...terreno({}, { x1: 0, x2: W, y1: 0, y2: L, margem: 150 }));
  const cena = montarCena(pecas);
  const orc = numerosDoOrcamento(ctx.orcamento);
  const resumo = [
    linha('medidas', 'Medidas', `${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m`),
    linha('medidas', 'Telha', `${T.nome}, uma água, inclinação ${porcento(i)}`),
    ...(orc.tuboDeAcoM !== null ? [linha('orcamento', 'Tubo de aço (do orçamento)', `${textoDoNumero(orc.tuboDeAcoM, 0)} m (barras de 6 m)`)] : []),
    ...(orc.areaDeTelhaM2 !== null ? [linha('orcamento', 'Área de telha (do orçamento)', `${textoDoNumero(orc.areaDeTelhaM2, 1)} m²`)] : []),
    linha('estrutura', 'Pilares', `${xs.length * ys.length} de tubo ${tubo} × ${tubo} cm, a cada ${metros((L - tubo) / (nY - 1))}`),
    linha('estrutura', 'Terças', `a cada ${metros(terc.espacamento)} (até ${metros(terc.maximo)} com ${T.nome})`),
  ];
  return {
    ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: altura, pavimentos: 1 },
    telhado: { forma: 'uma-agua', telha: telhaId, inclinacao: i, areaM2: tel.areaM2 },
    estrutura: { pilares: xs.length * ys.length, tercas: terc },
    temPlanta: false, rotuloDaCobertura: 'telha', presumidos, resumo,
  };
}

// ───────────────────────── metal: mezanino ─────────────────────────

function receitaMezanino(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const area = Math.max(4, numero(completos.area, 20));
  const W = Math.max(200, Math.round((Math.sqrt(area / 1.25) * 100) / 5) * 5);
  const L = Math.max(200, Math.round((area * 1e4) / W / 5) * 5);
  const h = 280;
  const presumidos = [
    `Medidas pela área: ${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m.`,
    'Altura do piso do mezanino: 2,8 m (o comum).',
    ...presumidosDoModelo(modelo, completos, presumido, ['pisoMezanino', 'escada']),
  ];
  const est = { camada: 'estrutura', material: 'aco' };
  const pecas = [bloco({ tipo: 'piso', camada: 'arquitetura', material: 'piso-concreto' }, { x1: -100, x2: W + 160, y1: -100, y2: L + 100, z1: CHAO, z2: 0 })];
  const nX = Math.max(2, Math.ceil(W / 400) + 1);
  const nY = Math.max(2, Math.ceil(L / 400) + 1);
  const p = 15;
  const vaoX = W / (nX - 1);
  const vaoY = L / (nY - 1);
  const alturaViga = Math.max(15, Math.ceil(Math.max(vaoX, vaoY) / 20 / 5) * 5);
  const zv = h - 4 - alturaViga;
  for (let a = 0; a < nX; a += 1) {
    for (let b = 0; b < nY; b += 1) {
      const x = Math.round(Math.min(W - p, Math.max(0, a * vaoX - p / 2)));
      const y = Math.round(Math.min(L - p, Math.max(0, b * vaoY - p / 2)));
      pecas.push(bloco({ ...est, tipo: 'pilar' }, { x1: x, x2: x + p, y1: y, y2: y + p, z1: 0, z2: zv }));
    }
  }
  for (let b = 0; b < nY; b += 1) {
    const y = Math.round(Math.min(L - 10, Math.max(0, b * vaoY - 5)));
    pecas.push(bloco({ ...est, tipo: 'viga' }, { x1: 0, x2: W, y1: y, y2: y + 10, z1: zv, z2: h - 4 }));
  }
  const piso = numero(completos.pisoMezanino, 1);
  const material = piso === 2 ? 'chapa-xadrez' : (piso === 3 ? 'madeira' : 'placa-cimenticia');
  pecas.push(bloco({ tipo: 'piso', camada: 'arquitetura', material }, { x1: 0, x2: W, y1: 0, y2: L, z1: h - 4, z2: h }));
  // guarda-corpo na frente e nos lados (tubos)
  const gc = { camada: 'arquitetura', tipo: 'guarda-corpo', material: 'aco' };
  const temEscada = completos.escada !== false;
  const larguraDaEscada = 90;
  for (const [a, b] of [[[0, L - 3], [W, L - 3]], [[3, 0], [3, L]], [[W - 3, 0], [W - 3, temEscada ? L - larguraDaEscada - 20 : L]]]) {
    pecas.push(barra(gc, [a[0], a[1], h + 105], [b[0], b[1], h + 105], 5));
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 150) + 1);
    for (let k = 0; k < n; k += 1) {
      const x = a[0] + ((b[0] - a[0]) * k) / (n - 1);
      const y = a[1] + ((b[1] - a[1]) * k) / (n - 1);
      pecas.push(barra(gc, [x, y, h], [x, y, h + 103], 4));
    }
  }
  if (temEscada) {
    const corrida = Math.round((h / 18) * 28);
    pecas.push(...escada({ camada: 'arquitetura', material: 'aco' }, { x1: W + 10, x2: W + 10 + larguraDaEscada, y1: L - corrida, y2: L, z: 0, altura: h, eixo: 'y', sobeParaMais: false }));
  }
  pecas.push(...terreno({}, { x1: -100, x2: W + 160, y1: -100, y2: L + 100, margem: 100 }));
  const cena = montarCena(pecas);
  const orc = numerosDoOrcamento(ctx.orcamento);
  const resumo = [
    linha('medidas', 'Medidas', `${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m (${textoDoNumero(area, 0)} m²), piso a ${metros(h)}`),
    ...(orc.acoEstruturaKg !== null ? [linha('orcamento', 'Aço da estrutura (do orçamento)', `${textoDoNumero(orc.acoEstruturaKg, 0)} kg (${textoDoNumero(orc.acoEstruturaKg / area, 1)} kg/m²)`)] : []),
    linha('estrutura', 'Pilares', `${nX * nY} de ${p} × ${p} cm`),
    linha('estrutura', 'Vigas', `${alturaViga} cm de altura (vão ÷ 20, vão maior de ${metros(Math.max(vaoX, vaoY))})`),
  ];
  return {
    ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: h, pavimentos: 1 },
    telhado: null, estrutura: { pilares: nX * nY, alturaViga }, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo,
  };
}

// ───────────────────────── primitivas da parte 2 ─────────────────────────

/**
 * Prisma reto de base convexa ([x, y] em volta), de z1 a z2: o tanque da fossa, o mourão roliço, o degrau da escada
 * caracol.
 */
export function prisma(o, base, z1, z2, { tampa = true, fundo = false } = {}) {
  if (!Array.isArray(base) || base.length < 3 || !(z2 > z1)) return null;
  const cx = base.reduce((s, p) => s + p[0], 0) / base.length;
  const cy = base.reduce((s, p) => s + p[1], 0) / base.length;
  const faces = [];
  for (let k = 0; k < base.length; k += 1) {
    const a = base[k];
    const b = base[(k + 1) % base.length];
    faces.push(poligono([[a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z2], [a[0], a[1], z2]], [(a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0]));
  }
  if (tampa) faces.push(poligono(base.map(([x, y]) => [x, y, z2]), [0, 0, 1]));
  if (fundo) faces.push(poligono(base.map(([x, y]) => [x, y, z1]), [0, 0, -1]));
  return peca({ ...o, faces });
}

/** Cilindro em pé (um prisma de `lados` lados). */
export function cilindro(o, { x, y, raio, z1, z2, lados = 12, tampa = true }) {
  const base = Array.from({ length: lados }, (_, k) => [x + raio * Math.cos((2 * Math.PI * k) / lados), y + raio * Math.sin((2 * Math.PI * k) / lados)]);
  return prisma(o, base, z1, z2, { tampa });
}

/** Uma linha (cano, eletroduto, fio, arame): barras de ponto a ponto. */
export function trilha(o, pontos, secao = 4) {
  const out = [];
  for (let k = 0; k + 1 < pontos.length; k += 1) {
    const b = barra(o, pontos[k], pontos[k + 1], secao);
    if (b) out.push(b);
  }
  return out;
}

/** Cômodo aberto (casa de boneca): piso, as paredes do fundo e da esquerda inteiras; a da frente e a da direita baixas. */
function comodoAberto(o, { x0 = 0, y0 = 0, W, L, pe, t = 15, materiais = {}, altas = ['fundo', 'esquerda'], baixa = 25, vaos = {}, opacidadeDoPiso }) {
  const m = { piso: 'piso', fundo: 'parede', esquerda: 'parede', frente: 'parede', direita: 'parede', ...materiais };
  const pecas = [bloco({ ...o, tipo: 'piso', material: m.piso, ...(opacidadeDoPiso ? { opacidade: opacidadeDoPiso } : {}) }, { x1: x0, x2: x0 + W, y1: y0, y2: y0 + L, z1: CHAO, z2: 0 })];
  const def = [
    ['fundo', 'x', x0, x0 + W, y0, y0 + t],
    ['frente', 'x', x0, x0 + W, y0 + L - t, y0 + L],
    ['esquerda', 'y', y0 + t, y0 + L - t, x0, x0 + t],
    ['direita', 'y', y0 + t, y0 + L - t, x0 + W - t, x0 + W],
  ];
  for (const [lado, eixo, a1, a2, t1, t2] of def) {
    const z2 = altas.includes(lado) ? pe : baixa;
    if (!(z2 > 0)) continue;
    pecas.push(...parede({ ...o, tipo: 'parede', material: m[lado] }, { eixo, a1, a2, t1, t2, z1: 0, z2, vaos: vaos[lado] || [] }));
  }
  return pecas.filter(Boolean);
}

/** As etapas do orçamento que têm medida (o que a obra mexe), pelo serviço. */
function servicosDoOrcamento(orcamento) {
  const etapas = orcamento && Array.isArray(orcamento.etapas) ? orcamento.etapas : [];
  return new Set(etapas.filter((e) => e && e.ativo !== false && !e.removido && Number(e.medida) > 0).map((e) => e.servico));
}

/** A soma das medidas das etapas de uns serviços (só soma; null quando o orçamento não tem). */
function medidaDoOrcamento(orcamento, servicos) {
  const etapas = orcamento && Array.isArray(orcamento.etapas) ? orcamento.etapas : [];
  const achadas = etapas.filter((e) => e && e.ativo !== false && !e.removido && servicos.includes(e.servico) && Number.isFinite(Number(e.medida)));
  return achadas.length ? arred(achadas.reduce((s, e) => s + Number(e.medida), 0), 2) : null;
}

/** Até quantos metros o desenho mostra de uma obra comprida (muro, cerca, alambrado): o resto é igual. */
const COMPRIMENTO_MOSTRADO = 3000;

function comprimentoMostrado(cm, presumidos, nome) {
  if (cm <= COMPRIMENTO_MOSTRADO) return cm;
  presumidos.push(`O desenho mostra ${metros(COMPRIMENTO_MOSTRADO)} dos ${metros(cm)} ${nome} (o resto é igual).`);
  return COMPRIMENTO_MOSTRADO;
}

const inteiroEntre = (v, min, max, padrao) => Math.max(min, Math.min(max, Math.round(numero(v, padrao))));
const de5 = (cm) => Math.round(cm / 5) * 5;

/** Largura e comprimento (cm) de um retângulo pela área (m²) e pela proporção (comprimento ÷ largura). */
function ladosPelaArea(areaM2, proporcao = 1.3, minimo = 100) {
  const a = Math.max(0.5, numero(areaM2, 10));
  const W = Math.max(minimo, de5(Math.sqrt(a / proporcao) * 100));
  const L = Math.max(minimo, de5((a * 1e4) / W));
  return { W, L };
}

/** Pilares de um retângulo: nas quinas e a cada `vao` no máximo nos lados (centros em cm). */
function eixosDoRetangulo(comprimento, vao) {
  const n = Math.max(1, Math.ceil(comprimento / vao));
  return Array.from({ length: n + 1 }, (_, k) => Math.round((comprimento * k) / n));
}

// ───────────────────────── paisagismo da casa (lote, gramado, árvores, caminho, muro e lazer) ─────────────────────────

/** Os itens de lazer que o 3D sabe pôr no terreno (as chaves de dados/lazer.json). */
export const ITENS_DO_LAZER_3D = Object.freeze(['piscina', 'deck', 'area-gourmet', 'area-churrasqueira', 'jardim', 'ducha', 'calcada-em-volta', 'calcada-frente', 'muro', 'garagem']);

/**
 * O lazer das outras obras da mesma casa (a área de lazer da calculadora vira uma obra montada por serviços, com um
 * local por item; a piscina, a área gourmet e o muro podem ser obras do tipo).
 * @param {object[]} irmas as outras obras da casa ({tipo, parametros})
 * @param {Record<string, string[]>} locaisPorObra os nomes dos locais de cada obra (id → nomes)
 * @param {object[]} itensDoLazer os itens de dados/lazer.json ({chave, local, tamanho})
 * @returns {Array<{chave: string, largura?: number, comprimento?: number, area?: number, altura?: number}>}
 */
export function lazerDasObras(irmas, locaisPorObra = {}, itensDoLazer = []) {
  const saida = new Map();
  const porLocal = new Map((itensDoLazer || []).filter((i) => i && i.local && i.chave).map((i) => [String(i.local), i.chave]));
  for (const o of irmas || []) {
    if (!o || o.removido) continue;
    const p = o.parametros && typeof o.parametros === 'object' ? o.parametros : {};
    if (o.tipo === 'piscina') saida.set('piscina', { chave: 'piscina', largura: numero(p.largura) || undefined, comprimento: numero(p.comprimento) || undefined, area: numero(p.area) || undefined });
    else if (o.tipo === 'area-gourmet') saida.set('area-gourmet', { chave: 'area-gourmet', area: numero(p.area) || undefined });
    else if (o.tipo === 'muro') saida.set('muro', { chave: 'muro', altura: numero(p.altura) || undefined });
    for (const nome of locaisPorObra[o.id] || []) {
      const chave = porLocal.get(String(nome));
      if (chave && ITENS_DO_LAZER_3D.includes(chave) && !saida.has(chave)) saida.set(chave, { chave });
    }
  }
  return ITENS_DO_LAZER_3D.filter((c) => saida.has(c)).map((c) => saida.get(c));
}

/** As quatro tiras entre um retângulo de fora e um de dentro (a borda da piscina, o deck em volta). */
function moldura(fora, miolo) {
  return [
    { x1: fora.x1, x2: fora.x2, y1: miolo.y2, y2: fora.y2 }, { x1: fora.x1, x2: fora.x2, y1: fora.y1, y2: miolo.y1 },
    { x1: fora.x1, x2: miolo.x1, y1: miolo.y1, y2: miolo.y2 }, { x1: miolo.x2, x2: fora.x2, y1: miolo.y1, y2: miolo.y2 },
  ].filter((r) => r.x2 - r.x1 > 0.5 && r.y2 - r.y1 > 0.5);
}

/** Retângulos livres de um lote, tirando os ocupados (grade pelas bordas, juntando as células em tiras). */
function livresDoLote(lote, ocupados) {
  const xs = [...new Set([lote.x1, lote.x2, ...ocupados.flatMap((r) => [r.x1, r.x2])])].filter((x) => x >= lote.x1 && x <= lote.x2).sort((a, b) => a - b);
  const ys = [...new Set([lote.y1, lote.y2, ...ocupados.flatMap((r) => [r.y1, r.y2])])].filter((y) => y >= lote.y1 && y <= lote.y2).sort((a, b) => a - b);
  const saida = [];
  for (let j = 0; j + 1 < ys.length; j += 1) {
    let aberta = null;
    for (let i = 0; i + 1 < xs.length; i += 1) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cy = (ys[j] + ys[j + 1]) / 2;
      const livre = !ocupados.some((r) => cx > r.x1 && cx < r.x2 && cy > r.y1 && cy < r.y2);
      if (livre) {
        if (aberta) aberta.x2 = xs[i + 1];
        else aberta = { x1: xs[i], x2: xs[i + 1], y1: ys[j], y2: ys[j + 1] };
      } else if (aberta) { saida.push(aberta); aberta = null; }
    }
    if (aberta) saida.push(aberta);
  }
  return saida.filter((r) => r.x2 - r.x1 > 0.5 && r.y2 - r.y1 > 0.5);
}

/** Área coberta de churrasqueira ou gourmet no quintal: piso, pilares, telhado de uma água e a bancada. */
function quiosque(o, { x1, x2, y1, y2 }) {
  const pecas = [bloco({ ...o, tipo: 'piso', material: 'piso-concreto' }, { x1, x2, y1, y2, z1: CHAO, z2: 5 })];
  const p = 15;
  for (const [x, y] of [[x1, y1], [x2 - p, y1], [x1, y2 - p], [x2 - p, y2 - p]]) {
    pecas.push(bloco({ ...o, tipo: 'pilar', material: 'madeira' }, { x1: x, x2: x + p, y1: y, y2: y + p, z1: 5, z2: 250 }));
  }
  pecas.push(bloco({ ...o, tipo: 'bancada', material: 'granito' }, { x1: x1 + p, x2: x2 - p, y1: y1 + p, y2: y1 + p + 60, z1: 5, z2: 95 }));
  pecas.push(bloco({ ...o, tipo: 'churrasqueira', material: 'tijolo' }, { x1: x1 + p, x2: x1 + p + 80, y1: y1 + p, y2: y1 + p + 60, z1: 95, z2: 210 }));
  const t = telhado({ ...o, tipo: 'telhado', material: 'telha-ceramica' }, { forma: 'uma-agua', x1, x2, y1, y2, z: 250, inclinacao: 0.3, beiral: 30, cumeeira: 'x' });
  pecas.push(...t.pecas);
  return pecas.filter(Boolean);
}

/**
 * O paisagismo em volta da casa: o lote (o terreno da obra ou uma margem), o gramado, as árvores e os arbustos, o
 * caminho da porta ao portão, o muro com portão e o lazer (piscina, deck, área gourmet...).
 * @returns {{pecas: object[], lote: object, presumidos: string[], itens: string[]}}
 */
/**
 * O lote pelas medidas do terreno (cm), com a construção W × L no meio da largura e a frente a metade da sobra do
 * comprimento (de 1,5 m a 5 m). null quando o terreno não foi informado ou não cabe a construção com 30 cm de cada
 * lado. A mesma regra do paisagismo do 3D e da implantação dos desenhos do estudo (js/nucleo/desenhos.js).
 * @returns {{x1: number, x2: number, y1: number, y2: number, doTerreno: true}|null}
 */
export function loteNoTerreno(W, L, tl, tc) {
  if (!(tl >= W + 60 && tc >= L + 60)) return null;
  const frente = Math.max(150, Math.min(500, (tc - L) * 0.5));
  const x1 = -Math.round((tl - W) / 2);
  return { x1, x2: x1 + tl, y2: L + Math.round(frente), y1: L + Math.round(frente) - tc, doTerreno: true };
}

function paisagismoDaCasa({ W, L, completos, portaX, lazer = [], vagas = 0 }) {
  const pecas = [];
  const presumidos = [];
  const itens = [];
  const pz = { camada: 'paisagismo' };
  const tem = (c) => lazer.find((i) => i.chave === c);
  const metro = (v) => numero(v) * 100;
  // o lazer no quintal de trás, da esquerda para a direita
  const pedidos = [];
  const piscinaItem = tem('piscina');
  if (piscinaItem) {
    let pl = metro(piscinaItem.largura);
    let pc = metro(piscinaItem.comprimento);
    if (!(pl > 0 && pc > 0)) {
      const a = numero(piscinaItem.area, 0);
      if (a > 0) { pl = Math.max(200, de5(Math.sqrt(a / 2) * 100)); pc = de5((a * 1e4) / pl); } else { pl = 325; pc = 600; }
    }
    pedidos.push({ chave: 'piscina', w: Math.max(pl, pc), d: Math.min(pl, pc), folga: tem('deck') ? 120 : 60 });
  }
  if (tem('area-gourmet') || tem('area-churrasqueira')) {
    const a = numero((tem('area-gourmet') || {}).area, 0);
    const lados = a > 4 ? ladosPelaArea(a, 1.2, 250) : { W: 500, L: 400 };
    pedidos.push({ chave: tem('area-gourmet') ? 'area-gourmet' : 'area-churrasqueira', w: Math.min(800, lados.L), d: Math.min(600, lados.W), folga: 40 });
  }
  if (tem('deck') && !piscinaItem) pedidos.push({ chave: 'deck', w: 400, d: 300, folga: 30 });
  const fundoDoLazer = pedidos.reduce((m, p) => Math.max(m, p.d + 2 * p.folga), 0);
  const larguraDoLazer = pedidos.reduce((s, p) => s + p.w + 2 * p.folga + 60, 0);

  // o lote
  const tl = metro(completos.terrenoLargura);
  const tc = metro(completos.terrenoComprimento);
  let lote = loteNoTerreno(W, L, tl, tc);
  if (lote) {
    presumidos.push(`Casa no meio do terreno de ${textoDoNumero(tl / 100)} × ${textoDoNumero(tc / 100)} m, a ${metros(lote.y2 - L)} da frente.`);
  } else {
    const lado = Math.max(200, Math.ceil((larguraDoLazer - W) / 2 / 50) * 50);
    const fundo = Math.max(300, fundoDoLazer + 150);
    lote = { x1: -lado, x2: W + lado, y1: -fundo, y2: L + 500 };
    presumidos.push(`Sem as medidas do terreno: o desenho põe ${metros(lado)} dos lados, ${metros(500)} na frente e ${metros(fundo)} no fundo da casa.`);
  }
  const ocupados = [{ x1: 0, x2: W, y1: 0, y2: L }];
  const muroT = 15;
  const temMuro = true;
  const dentro = { x1: lote.x1 + muroT, x2: lote.x2 - muroT, y1: lote.y1 + muroT, y2: lote.y2 - muroT };

  // calçada em volta da casa
  if (tem('calcada-em-volta')) {
    const c = 80;
    for (const r of [{ x1: -c, x2: W + c, y1: L, y2: L + c }, { x1: -c, x2: W + c, y1: -c, y2: 0 }, { x1: -c, x2: 0, y1: 0, y2: L }, { x1: W, x2: W + c, y1: 0, y2: L }]) {
      const rr = { x1: Math.max(dentro.x1, r.x1), x2: Math.min(dentro.x2, r.x2), y1: Math.max(dentro.y1, r.y1), y2: Math.min(dentro.y2, r.y2) };
      if (rr.x2 > rr.x1 && rr.y2 > rr.y1) { pecas.push(bloco({ ...pz, tipo: 'calcada', material: 'piso-concreto' }, { ...rr, z1: CHAO, z2: CHAO + 3 })); ocupados.push(rr); }
    }
    itens.push('calçada em volta da casa');
  }
  // o caminho da porta ao portão
  const px = Math.max(60, Math.min(W - 60, numero(portaX, W * 0.3)));
  const caminho = { x1: px - 50, x2: px + 50, y1: L, y2: dentro.y2 };
  if (caminho.y2 > caminho.y1 + 10) {
    pecas.push(bloco({ ...pz, tipo: 'caminho', material: 'piso-concreto' }, { ...caminho, z1: CHAO, z2: CHAO + 3 }));
    ocupados.push(caminho);
  }
  // a entrada do carro (vaga), do lado oposto ao da porta
  let portaoCarro = null;
  let garagem = null;
  if (vagas > 0 || tem('garagem')) {
    const lado = px < W / 2 ? 'direita' : 'esquerda';
    const g1 = lado === 'direita' ? Math.max(caminho.x2 + 60, W - 300) : Math.min(caminho.x1 - 360, 0);
    const g = { x1: Math.max(dentro.x1, g1), x2: Math.min(dentro.x2, g1 + 300), y1: L, y2: dentro.y2 };
    if (g.x2 - g.x1 >= 250 && g.y2 > g.y1 + 10 && !(g.x1 < caminho.x2 && caminho.x1 < g.x2)) {
      pecas.push(bloco({ ...pz, tipo: 'caminho', material: 'piso-concreto' }, { ...g, z1: CHAO, z2: CHAO + 3 }));
      ocupados.push(g);
      garagem = g;
      portaoCarro = { a1: g.x1, a2: g.x2 };
    }
  }
  // o lazer no fundo
  let xLivre = Math.max(dentro.x1 + 40, Math.min(0, dentro.x2 - larguraDoLazer));
  const lazerPosto = [];
  for (const p of pedidos) {
    const yb = -100; // a frente do lazer fica a 1 m do fundo da casa
    const r = { x1: xLivre, x2: xLivre + p.w + 2 * p.folga, y2: yb, y1: yb - p.d - 2 * p.folga };
    if (r.x2 > dentro.x2 - 20 || r.y1 < dentro.y1 + 20) {
      presumidos.push(`Não coube no fundo do terreno: ${{ piscina: 'piscina', 'area-gourmet': 'área gourmet', 'area-churrasqueira': 'área de churrasqueira', deck: 'deck' }[p.chave]}.`);
      continue;
    }
    xLivre = r.x2 + 60;
    ocupados.push(r);
    const miolo = { x1: r.x1 + p.folga, x2: r.x2 - p.folga, y1: r.y1 + p.folga, y2: r.y2 - p.folga };
    lazerPosto.push({ chave: p.chave, ...r, miolo, deck: Boolean(tem('deck')) });
    if (p.chave === 'piscina') {
      for (const q of moldura(r, miolo)) {
        if (tem('deck')) pecas.push(...deck(pz, q));
        else pecas.push(bloco({ ...pz, tipo: 'calcada', material: 'pedra' }, { ...q, z1: CHAO, z2: CHAO + 3 }));
      }
      if (tem('deck')) itens.push('deck');
      pecas.push(...piscina(pz, { ...miolo, borda: 0, z: tem('deck') ? CHAO + 15 : CHAO + 3, profundidade: 140 }));
      itens.push('piscina');
    } else if (p.chave === 'deck') {
      pecas.push(...deck(pz, miolo));
      itens.push('deck');
    } else {
      pecas.push(...quiosque(pz, miolo));
      pecas.push(bloco({ ...pz, tipo: 'calcada', material: 'piso-concreto' }, { ...r, z1: CHAO, z2: CHAO + 2 }));
      itens.push(p.chave === 'area-gourmet' ? 'área gourmet' : 'área de churrasqueira');
    }
  }
  if (tem('ducha')) {
    const x = Math.min(dentro.x2 - 60, xLivre + 30);
    const y = -160;
    if (x > dentro.x1 + 40) {
      pecas.push(bloco({ ...pz, tipo: 'ducha', material: 'inox' }, { x1: x - 4, x2: x + 4, y1: y - 4, y2: y + 4, z1: CHAO, z2: 230 }));
      pecas.push(bloco({ ...pz, tipo: 'ducha', material: 'inox' }, { x1: x - 4, x2: x + 40, y1: y - 4, y2: y + 4, z1: 222, z2: 230 }));
      ocupados.push({ x1: x - 20, x2: x + 50, y1: y - 20, y2: y + 20 });
      lazerPosto.push({ chave: 'ducha', x1: x - 20, x2: x + 50, y1: y - 20, y2: y + 20 });
      itens.push('ducha');
    }
  }
  // o muro com portão em volta do lote (a calçada da frente fica do lado de fora)
  const alturaDoMuro = Math.round(Math.min(300, Math.max(120, metro((tem('muro') || {}).altura) || 180)));
  if (temMuro) {
    const z = CHAO;
    const portoes = [{ a1: caminho.x1 - 5, a2: caminho.x2 + 5, altura: Math.min(alturaDoMuro, 200) }];
    if (portaoCarro) portoes.push({ ...portaoCarro, altura: Math.min(alturaDoMuro, 220) });
    const vaos = portoes.map((g) => ({ a1: g.a1, a2: g.a2, z1: z, z2: z + g.altura }));
    pecas.push(...parede({ ...pz, tipo: 'muro', material: 'muro' }, { eixo: 'x', a1: lote.x1, a2: lote.x2, t1: lote.y2 - muroT, t2: lote.y2, z1: z, z2: z + alturaDoMuro, vaos }));
    for (const g of portoes) pecas.push(bloco({ ...pz, tipo: 'portao', material: 'portao' }, { x1: g.a1, x2: g.a2, y1: lote.y2 - muroT / 2 - 2, y2: lote.y2 - muroT / 2 + 2, z1: z, z2: z + g.altura }));
    pecas.push(...parede({ ...pz, tipo: 'muro', material: 'muro' }, { eixo: 'x', a1: lote.x1, a2: lote.x2, t1: lote.y1, t2: lote.y1 + muroT, z1: z, z2: z + alturaDoMuro }));
    pecas.push(...parede({ ...pz, tipo: 'muro', material: 'muro' }, { eixo: 'y', a1: lote.y1 + muroT, a2: lote.y2 - muroT, t1: lote.x1, t2: lote.x1 + muroT, z1: z, z2: z + alturaDoMuro }));
    pecas.push(...parede({ ...pz, tipo: 'muro', material: 'muro' }, { eixo: 'y', a1: lote.y1 + muroT, a2: lote.y2 - muroT, t1: lote.x2 - muroT, t2: lote.x2, z1: z, z2: z + alturaDoMuro }));
    itens.push(`muro de ${metros(alturaDoMuro)} com portão`);
  }
  if (tem('calcada-frente')) {
    pecas.push(bloco({ ...pz, tipo: 'calcada', material: 'piso-concreto' }, { x1: lote.x1, x2: lote.x2, y1: lote.y2, y2: lote.y2 + 150, z1: CHAO, z2: CHAO + 3 }));
    itens.push('calçada da frente');
  }
  // árvores e arbustos: nos cantos livres da frente e do fundo; arbustos na frente da casa
  const livres = livresDoLote(dentro, ocupados);
  const cabe = (x, y, r) => livres.some((q) => x - r >= q.x1 && x + r <= q.x2 && y - r >= q.y1 && y + r <= q.y2);
  const arvores = [
    [dentro.x1 + 120, dentro.y2 - 120], [dentro.x2 - 120, dentro.y2 - 120], [dentro.x1 + 120, dentro.y1 + 120], [dentro.x2 - 120, dentro.y1 + 120],
  ];
  let nArvores = 0;
  for (const [x, y] of arvores) {
    if (!cabe(x, y, 90)) continue;
    pecas.push(...arvore(pz, { x, y, altura: 420 + 40 * (nArvores % 2), copa: 170 }));
    ocupados.push({ x1: x - 10, x2: x + 10, y1: y - 10, y2: y + 10 });
    nArvores += 1;
  }
  let nArbustos = 0;
  for (let x = 50; x <= W - 50; x += 110) {
    const y = L + 60;
    if (x > caminho.x1 - 40 && x < caminho.x2 + 40) continue;
    if (!cabe(x, y, 35)) continue;
    pecas.push(...arbusto(pz, { x, y, tamanho: 70 }));
    nArbustos += 1;
  }
  if (tem('jardim')) {
    for (let x = dentro.x1 + 60; x <= dentro.x2 - 60; x += 140) {
      const y = dentro.y1 + 50;
      if (cabe(x, y, 35)) { pecas.push(...arbusto(pz, { x, y, tamanho: 60 })); nArbustos += 1; }
    }
    itens.push('jardim');
  }
  // o gramado: o que sobrou do lote (nada passa por baixo da casa nem do caminho)
  for (const r of livres) pecas.push(...gramado(pz, r));
  itens.unshift('gramado', ...(nArvores ? [`${nArvores} ${nArvores === 1 ? 'árvore' : 'árvores'}`] : []), ...(nArbustos ? ['arbustos'] : []), 'caminho até o portão');
  // o mapa do lote para o desenho em WebGL (js/nucleo/jardim-3d.js, detalhes-3d.js): onde cada coisa ficou, em cm
  const mapa = {
    lote: { ...lote }, dentro, casa: { x1: 0, x2: W, y1: 0, y2: L }, caminho: caminho.y2 > caminho.y1 + 10 ? caminho : null,
    garagem, lazer: lazerPosto, calcadaEmVolta: Boolean(tem('calcada-em-volta')), calcadaFrente: Boolean(tem('calcada-frente')),
    alturaDoMuro, muro: muroT, livres, jardim: Boolean(tem('jardim')),
  };
  return { pecas, lote, presumidos, itens, mapa };
}

// ───────────────────────── prédio ─────────────────────────

/** Janelas de uma fachada: vãos de `largura` a cada `passo`, longe das pontas e da porta. */
function janelasDaFachada(a1, a2, { largura = 150, passo = 320, peitoril = 100, altura = 120, z0 = 0, fora = [] }) {
  const vaos = [];
  const n = Math.max(1, Math.floor((a2 - a1 - 100) / passo));
  const sobra = (a2 - a1 - n * passo) / 2;
  for (let k = 0; k < n; k += 1) {
    const c = a1 + sobra + passo * (k + 0.5);
    const v = { a1: Math.round(c - largura / 2), a2: Math.round(c + largura / 2), z1: z0 + peitoril, z2: z0 + peitoril + altura };
    if (fora.some(([f1, f2]) => v.a1 < f2 + 30 && v.a2 > f1 - 30)) continue;
    vaos.push(v);
  }
  return vaos;
}

function receitaPredio(tipo, completos, ctx) {
  const { modelo, presumido, opcoes } = ctx;
  const v = variaveis(completos, modelo);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['pavimentos', 'peDireito', 'aptosPorAndar']);
  const N = inteiroEntre(completos.pavimentos, 1, 30, 4);
  const areaAndar = Math.max(30, numero(v.areaAndar, numero(completos.area, 400) / N));
  let W = Math.round(numero(completos.construcaoLargura) * 100);
  let L = Math.round(numero(completos.construcaoComprimento) * 100);
  if (!(W > 0 && L > 0)) {
    ({ W, L } = ladosPelaArea(areaAndar, 1.4, 600));
    presumidos.push(`Cada andar como um retângulo de ${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m, pela área do andar.`);
  }
  const pe = Math.round(Math.min(400, Math.max(240, numero(completos.peDireito, 2.8) * 100)));
  const ref = REFERENCIAS_3D;
  const andar = pe + ref.laje;
  const camadas = new Set(opcoes.camadas || CAMADAS);
  const comEstrutura = camadas.has('estrutura');
  const pilotis = completos.garagemTerreo === true;
  const t = 15;
  // estrutura sugerida (para estudo): grade de pilares a cada 5 m no máximo
  const xs = eixosDoRetangulo(W, 500);
  const ys = eixosDoRetangulo(L, 500);
  const vaoX = W / (xs.length - 1);
  const vaoY = L / (ys.length - 1);
  const areaDeInfluencia = areaAndar / (xs.length * ys.length);
  const carga = cargaNoPilar(areaDeInfluencia, N);
  const pilar = sugerirPilar(carga);
  const viga = sugerirViga(Math.max(vaoX, vaoY));
  const sapata = sugerirSapata(carga, pilar);
  const laje = sugerirLaje(Math.min(vaoX, vaoY));
  const pilares = [];
  for (const x of xs) {
    for (const y of ys) {
      const borda = x === 0 || x === W || y === 0 || y === L;
      if (!borda && !pilotis && !comEstrutura) continue;
      const cx = Math.min(W - pilar.h / 2, Math.max(pilar.h / 2, x));
      const cy = Math.min(L - pilar.b / 2, Math.max(pilar.b / 2, y));
      pilares.push({ x1: Math.round(cx - pilar.h / 2), x2: Math.round(cx + pilar.h / 2), y1: Math.round(cy - pilar.b / 2), y2: Math.round(cy + pilar.b / 2), borda });
    }
  }
  const pecas = [bloco({ tipo: 'base', camada: 'arquitetura', material: 'base' }, { x1: 0, x2: W, y1: 0, y2: L, z1: CHAO, z2: 0 })];
  const porta = [Math.round(W / 2 - 90), Math.round(W / 2 + 90)];
  for (let k = 0; k < N; k += 1) {
    const z0 = k * andar;
    const topo = comEstrutura ? z0 + pe - viga.altura : z0 + pe;
    const ehPilotis = k === 0 && pilotis;
    if (!ehPilotis) {
      // as fachadas; com a estrutura, os pilares da borda entram no lugar da parede
      const lados = [
        { eixo: 'x', a1: 0, a2: W, t1: L - t, t2: L, frente: true },
        { eixo: 'x', a1: 0, a2: W, t1: 0, t2: t },
        { eixo: 'y', a1: t, a2: L - t, t1: 0, t2: t },
        { eixo: 'y', a1: t, a2: L - t, t1: W - t, t2: W },
      ];
      for (const l of lados) {
        const fora = [];
        const vaos = [];
        if (l.frente && k === 0) { vaos.push({ a1: porta[0], a2: porta[1], z1: z0, z2: z0 + 230 }); fora.push(porta); }
        if (comEstrutura) {
          for (const p of pilares.filter((q) => q.borda)) {
            const dentro = l.eixo === 'x' ? (p.y1 < l.t2 && p.y2 > l.t1) : (p.x1 < l.t2 && p.x2 > l.t1);
            if (!dentro) continue;
            const [b1, b2] = l.eixo === 'x' ? [p.x1, p.x2] : [p.y1, p.y2];
            vaos.push({ a1: b1, a2: b2, z1: z0, z2: topo });
            fora.push([b1, b2]);
          }
        }
        const janelas = janelasDaFachada(l.a1, l.a2, { z0, fora });
        vaos.push(...janelas);
        pecas.push(...parede({ tipo: 'parede', camada: 'arquitetura', material: 'parede', pavimento: k }, { eixo: l.eixo, a1: l.a1, a2: l.a2, t1: l.t1, t2: l.t2, z1: z0, z2: topo, vaos }));
        for (const j of janelas) {
          const meio = (l.t1 + l.t2) / 2;
          const c = l.eixo === 'x' ? { x1: j.a1, x2: j.a2, y1: meio - 1, y2: meio + 1 } : { x1: meio - 1, x2: meio + 1, y1: j.a1, y2: j.a2 };
          pecas.push(bloco({ tipo: 'vidro', camada: 'arquitetura', material: 'vidro', pavimento: k }, { ...c, z1: j.z1, z2: j.z2 }));
        }
        if (l.frente && k === 0) pecas.push(bloco({ tipo: 'porta', camada: 'arquitetura', material: 'vidro' }, { x1: porta[0], x2: porta[1], y1: L - t / 2 - 1, y2: L - t / 2 + 1, z1: z0, z2: z0 + 230 }));
      }
    }
    // pilares: da estrutura (com a camada) ou os do térreo aberto (pilotis)
    for (const p of pilares) {
      if (!comEstrutura && !(ehPilotis)) continue;
      pecas.push(bloco({ tipo: 'pilar', camada: comEstrutura ? 'estrutura' : 'arquitetura', material: 'concreto', pavimento: k }, { x1: p.x1, x2: p.x2, y1: p.y1, y2: p.y2, z1: z0, z2: topo }));
    }
    if (comEstrutura) {
      for (const [eixo, posicoes, comp] of [['x', ys, W], ['y', xs, L]]) {
        for (const pos of posicoes) {
          const c0 = Math.min((eixo === 'x' ? L : W) - t, Math.max(0, pos - t / 2));
          const c = eixo === 'x' ? { x1: 0, x2: comp, y1: c0, y2: c0 + t } : { x1: c0, x2: c0 + t, y1: 0, y2: comp };
          pecas.push(bloco({ tipo: 'viga', camada: 'estrutura', material: 'concreto', pavimento: k }, { ...c, z1: topo, z2: z0 + pe }));
        }
      }
    }
    // a laje do piso de cima (a última é a cobertura)
    const ultima = k === N - 1;
    pecas.push(bloco({ tipo: 'laje', camada: ultima ? 'cobertura' : 'arquitetura', material: 'laje', pavimento: k }, { x1: 0, x2: W, y1: 0, y2: L, z1: z0 + pe, z2: z0 + andar }));
  }
  // em cima: platibanda, telhado baixo de fibrocimento, caixa d'água e a casa de máquinas do elevador
  const zt = N * andar;
  const cob = { camada: 'cobertura' };
  for (const c of [{ x1: 0, x2: W, y1: 0, y2: t }, { x1: 0, x2: W, y1: L - t, y2: L }, { x1: 0, x2: t, y1: t, y2: L - t }, { x1: W - t, x2: W, y1: t, y2: L - t }]) {
    pecas.push(bloco({ ...cob, tipo: 'platibanda', material: 'parede' }, { ...c, z1: zt, z2: zt + 100 }));
  }
  const tel = telhado({ ...cob, tipo: 'telhado', material: 'telha-fibrocimento' }, { forma: 'duas-aguas', x1: t + 20, x2: W - t - 20, y1: t + 20, y2: L - t - 20, z: zt + 30, inclinacao: 0.1, beiral: 0, testeira: 4 });
  pecas.push(...tel.pecas);
  const cx = Math.round(W / 2);
  const ycx = Math.round(L / 2);
  const zCumeeira = tel.cumeeiraZ;
  pecas.push(bloco({ ...cob, tipo: 'caixa-dagua', material: 'parede' }, { x1: cx - 160, x2: cx + 160, y1: ycx - 120, y2: ycx + 120, z1: zCumeeira, z2: zCumeeira + 160 }));
  if (completos.elevador === true) pecas.push(bloco({ ...cob, tipo: 'casa-de-maquinas', material: 'parede' }, { x1: cx + 200, x2: cx + 450, y1: ycx - 125, y2: ycx + 125, z1: zt, z2: zCumeeira + 120 }));
  // fundação
  if (comEstrutura) {
    for (const p of pilares) {
      const cxp = (p.x1 + p.x2) / 2;
      const cyp = (p.y1 + p.y2) / 2;
      const s = sapata.lado / 2;
      pecas.push(bloco({ tipo: 'pilar', camada: 'estrutura', material: 'concreto-fundacao' }, { x1: p.x1, x2: p.x2, y1: p.y1, y2: p.y2, z1: -120, z2: CHAO }));
      pecas.push(bloco({ tipo: 'sapata', camada: 'estrutura', material: 'concreto-fundacao' }, { x1: cxp - s, x2: cxp + s, y1: cyp - s, y2: cyp + s, z1: -120 - sapata.altura, z2: -120 }));
    }
  }
  pecas.push(...terreno({}, { x1: 0, x2: W, y1: 0, y2: L, margem: 400 }));
  pecas.push(...gramado({ camada: 'paisagismo' }, { x1: -300, x2: W + 300, y1: L + 150, y2: L + 350 }));
  pecas.push(...arvore({ camada: 'paisagismo' }, { x: -200, y: L + 250 }), ...arvore({ camada: 'paisagismo' }, { x: W + 200, y: L + 250 }));
  const cena = montarCena(pecas);
  const orc = numerosDoOrcamento(ctx.orcamento);
  const aptos = Math.round(numero(v.aptos, 0));
  const resumo = [
    linha('medidas', 'Medidas do andar', `${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m (${textoDoNumero(areaAndar, 0)} m²)`),
    linha('medidas', 'Andares', `${N}${pilotis ? ' (térreo de garagem)' : ''}${aptos ? `, ${aptos} apartamentos` : ''}`),
    linha('medidas', 'Altura de cada andar', metros(pe)),
    ...(orc.acoArmaduraKg !== null ? [linha('orcamento', 'Aço das armaduras (do orçamento)', `${textoDoNumero(orc.acoArmaduraKg, 0)} kg`)] : []),
    ...(orc.areaDoTelhadoM2 !== null ? [linha('orcamento', 'Área do telhado (do orçamento)', `${textoDoNumero(orc.areaDoTelhadoM2, 1)} m²`)] : []),
    linha('estrutura', 'Pilares', `${xs.length * ys.length} por andar, de ${pilar.b} × ${pilar.h} cm (uns ${textoDoNumero(carga, 0)} kN em cada, no térreo)`),
    linha('estrutura', 'Vigas', `${pilar.b} × ${viga.altura} cm (vão maior de ${metros(Math.max(vaoX, vaoY))})`),
    linha('estrutura', 'Sapatas', `${sapata.lado} × ${sapata.lado} cm, ${sapata.altura} cm de altura`),
    linha('estrutura', 'Laje', `${laje.espessura} cm (${laje.texto})`),
  ];
  if (carga * VALORES_DE_ESTUDO.pilarCm2PorKN > 25 * 60) presumidos.push('Prédio alto: o pilar do estudo para no maior da tabela; o projeto define a seção de verdade.');
  return {
    ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: pe, pavimentos: N },
    telhado: { forma: 'duas-aguas', telha: 'fibrocimento', areaM2: tel.areaM2 },
    estrutura: { pilar, viga, sapata, laje, carga, pilares: xs.length * ys.length },
    temPlanta: false, rotuloDaCobertura: 'telhado', camadasPossiveis: ['arquitetura', 'estrutura', 'cobertura', 'paisagismo', 'terreno'],
    presumidos, resumo,
  };
}

// ───────────────────────── piscina ─────────────────────────

function receitaPiscina(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const v = variaveis(completos, modelo);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['fundura']);
  let a = Math.round(numero(completos.largura) * 100);
  let b = Math.round(numero(completos.comprimento) * 100);
  if (!(a > 0 && b > 0)) {
    const lados = ladosPelaArea(numero(completos.area, 18), 2, 150);
    a = lados.W;
    b = lados.L;
    presumidos.push(`Medidas pela área: ${textoDoNumero(a / 100)} × ${textoDoNumero(b / 100)} m (a piscina comum é duas vezes mais comprida que larga).`);
  }
  const Lx = Math.max(a, b);
  const Ly = Math.min(a, b);
  const fundura = Math.round(Math.min(300, Math.max(60, numero(completos.fundura, 1.4) * 100)));
  const pecas = [];
  const arq = { camada: 'arquitetura' };
  const borda = 40;
  pecas.push(...piscina(arq, { x1: 0, x2: Lx, y1: 0, y2: Ly, profundidade: fundura, borda }));
  if (completos.prainha === true) {
    const areaP = numero(v.areaPrainha, 3) * 1e4;
    const px = Math.round(Math.min(Lx * 0.35, Math.max(100, areaP / Ly)));
    pecas.push(bloco({ ...arq, tipo: 'prainha', material: 'piscina-parede', cor: '#b6e0ee' }, { x1: 0, x2: px, y1: 0, y2: Ly, z1: CHAO - fundura, z2: CHAO - 45 }));
  }
  // o piso em volta (a medida do orçamento: "entorno")
  const entorno = numero(v.entorno, 0);
  const per = 2 * (Lx + Ly) / 100;
  const faixa = Math.round(Math.min(250, Math.max(60, entorno > 0 ? ((-per + Math.sqrt(per * per + 16 * entorno)) / 8) * 100 : 100)));
  const fora = { x1: -borda - faixa, x2: Lx + borda + faixa, y1: -borda - faixa, y2: Ly + borda + faixa };
  for (const q of moldura(fora, { x1: -borda, x2: Lx + borda, y1: -borda, y2: Ly + borda })) pecas.push(bloco({ ...arq, tipo: 'calcada', material: 'pedra' }, { ...q, z1: CHAO, z2: CHAO + 3 }));
  // a casca (estrutura): paredes e fundo de concreto
  const e = 15;
  const est = { camada: 'estrutura', material: 'concreto' };
  const zf = CHAO - fundura;
  for (const c of [{ x1: -e, x2: Lx + e, y1: -e, y2: 0 }, { x1: -e, x2: Lx + e, y1: Ly, y2: Ly + e }, { x1: -e, x2: 0, y1: 0, y2: Ly }, { x1: Lx, x2: Lx + e, y1: 0, y2: Ly }]) {
    pecas.push(bloco({ ...est, tipo: 'parede' }, { ...c, z1: zf - 12, z2: CHAO - 1 }, ['-x', '+x', '-y', '+y']));
  }
  pecas.push(bloco({ ...est, tipo: 'laje' }, { x1: -e, x2: Lx + e, y1: -e, y2: Ly + e, z1: zf - 12, z2: zf }, ['-x', '+x', '-y', '+y']));
  // o jardim em volta
  const pz = { camada: 'paisagismo' };
  const g = 250;
  const jardim = { x1: fora.x1 - g, x2: fora.x2 + g, y1: fora.y1 - g, y2: fora.y2 + g };
  for (const q of moldura(jardim, fora)) pecas.push(...gramado(pz, q));
  pecas.push(...arvore(pz, { x: jardim.x1 + 110, y: jardim.y1 + 110 }), ...arvore(pz, { x: jardim.x2 - 110, y: jardim.y1 + 110, altura: 380 }));
  for (let x = fora.x1 + 60; x < fora.x2 - 40; x += 120) pecas.push(...arbusto(pz, { x, y: jardim.y1 + 40, tamanho: 60 }));
  pecas.push(...terreno({}, { x1: fora.x1, x2: fora.x2, y1: fora.y1, y2: fora.y2, margem: g + 60 }));
  const cena = montarCena(pecas);
  const volume = (Lx / 100) * (Ly / 100) * (fundura / 100);
  const resumo = [
    linha('medidas', 'Medidas', `${textoDoNumero(Lx / 100)} × ${textoDoNumero(Ly / 100)} m, ${metros(fundura)} de fundura`),
    linha('medidas', 'Água', `uns ${textoDoNumero(volume, 1)} m³ (${textoDoNumero(volume * 1000, 0)} litros)`),
    ...(completos.prainha === true ? [linha('medidas', 'Prainha', `uns ${textoDoNumero(numero(v.areaPrainha, 0), 1)} m²`)] : []),
    ...(medidaDoOrcamento(ctx.orcamento, ['revestimento-pastilha']) !== null ? [linha('orcamento', 'Pastilha (do orçamento)', `${textoDoNumero(medidaDoOrcamento(ctx.orcamento, ['revestimento-pastilha']), 1)} m²`)] : []),
    ...(medidaDoOrcamento(ctx.orcamento, ['piso-externo']) !== null ? [linha('orcamento', 'Piso em volta (do orçamento)', `${textoDoNumero(medidaDoOrcamento(ctx.orcamento, ['piso-externo']), 1)} m²`)] : []),
    linha('estrutura', 'Paredes e fundo', `${e} cm de concreto armado, com impermeabilização`),
  ];
  return {
    ...cena, titulo: modelo.nome, tipo, medidas: { largura: Lx, comprimento: Ly, peDireito: fundura, pavimentos: 1 },
    telhado: null, estrutura: { parede: e }, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo,
  };
}

// ───────────────────────── laje ─────────────────────────

function receitaLaje(tipo, completos, ctx) {
  const { modelo, opcoes } = ctx;
  const presumidos = [];
  const area = Math.max(4, numero(completos.area, 30));
  const { W, L } = ladosPelaArea(area, 1.2, 250);
  presumidos.push(`A laje sobre um cômodo de ${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m, pela área.`);
  const pe = 280;
  const camadas = new Set(opcoes.camadas || CAMADAS);
  const comEstrutura = camadas.has('estrutura');
  const comCobertura = camadas.has('cobertura');
  const laje = sugerirLaje(Math.min(W, L));
  const viga = sugerirViga(Math.max(W, L));
  const terraco = completos.terraco === true;
  const t = 15;
  const topo = comEstrutura ? pe - viga.altura : pe;
  const pecas = [bloco({ tipo: 'base', camada: 'arquitetura', material: 'base' }, { x1: 0, x2: W, y1: 0, y2: L, z1: CHAO, z2: 0 })];
  const p = 15;
  const cantos = [[0, 0], [W - p, 0], [0, L - p], [W - p, L - p]];
  const lados = [
    { eixo: 'x', a1: 0, a2: W, t1: L - t, t2: L, vaos: [{ a1: Math.round(W * 0.3) - 45, a2: Math.round(W * 0.3) + 45, z1: 0, z2: 210 }, { a1: Math.round(W * 0.7) - 60, a2: Math.round(W * 0.7) + 60, z1: 100, z2: 220 }] },
    { eixo: 'x', a1: 0, a2: W, t1: 0, t2: t, vaos: [] },
    { eixo: 'y', a1: t, a2: L - t, t1: 0, t2: t, vaos: [] },
    { eixo: 'y', a1: t, a2: L - t, t1: W - t, t2: W, vaos: [{ a1: Math.round(L / 2) - 60, a2: Math.round(L / 2) + 60, z1: 100, z2: 220 }] },
  ];
  for (const l of lados) {
    const vaos = [...l.vaos];
    if (comEstrutura) {
      for (const [cx, cy] of cantos) {
        const [b1, b2] = l.eixo === 'x' ? [cx, cx + p] : [cy, cy + p];
        const dentro = l.eixo === 'x' ? (cy < l.t2 && cy + p > l.t1) : (cx < l.t2 && cx + p > l.t1);
        if (dentro) vaos.push({ a1: b1, a2: b2, z1: 0, z2: topo });
      }
    }
    pecas.push(...parede({ tipo: 'parede', camada: 'arquitetura', material: 'parede' }, { eixo: l.eixo, a1: l.a1, a2: l.a2, t1: l.t1, t2: l.t2, z1: 0, z2: topo, vaos }));
  }
  if (comEstrutura) {
    for (const [cx, cy] of cantos) pecas.push(bloco({ tipo: 'pilar', camada: 'estrutura', material: 'concreto' }, { x1: cx, x2: cx + p, y1: cy, y2: cy + p, z1: 0, z2: topo }));
    for (const c of [{ x1: 0, x2: W, y1: 0, y2: t }, { x1: 0, x2: W, y1: L - t, y2: L }, { x1: 0, x2: t, y1: t, y2: L - t }, { x1: W - t, x2: W, y1: t, y2: L - t }]) {
      pecas.push(bloco({ tipo: 'viga', camada: 'estrutura', material: 'concreto' }, { ...c, z1: topo, z2: pe }));
    }
    if (!comCobertura) {
      // as vigotas treliçadas no vão menor, com as lajotas entre elas
      const porX = W <= L;
      const vao = porX ? W : L;
      const comp = porX ? L : W;
      const passo = 42;
      const n = Math.floor((comp - 2 * t) / passo);
      for (let k = 0; k <= n; k += 1) {
        const pos = t + k * passo;
        const c = porX ? { x1: t, x2: vao - t, y1: pos, y2: pos + 12 } : { x1: pos, x2: pos + 12, y1: t, y2: vao - t };
        pecas.push(bloco({ tipo: 'vigota', camada: 'estrutura', material: 'concreto' }, { ...c, z1: pe, z2: pe + 4 }));
        if (k < n) {
          const d = porX ? { x1: t, x2: vao - t, y1: pos + 12, y2: pos + passo } : { x1: pos + 12, x2: pos + passo, y1: t, y2: vao - t };
          pecas.push(bloco({ tipo: 'lajota', camada: 'estrutura', material: 'lajota' }, { ...d, z1: pe, z2: pe + laje.espessura - 4 }));
        }
      }
    }
  }
  const cob = { camada: 'cobertura' };
  pecas.push(bloco({ ...cob, tipo: 'laje', material: 'laje' }, { x1: 0, x2: W, y1: 0, y2: L, z1: pe, z2: pe + laje.espessura }));
  const zl = pe + laje.espessura;
  if (terraco) {
    pecas.push(bloco({ ...cob, tipo: 'piso', material: 'piso-concreto' }, { x1: 0, x2: W, y1: 0, y2: L, z1: zl, z2: zl + 4 }));
    const gc = { ...cob, tipo: 'guarda-corpo', material: 'aco' };
    const zg = zl + 4;
    const quadro = [[5, 5], [W - 5, 5], [W - 5, L - 5], [5, L - 5], [5, 5]];
    for (let k = 0; k + 1 < quadro.length; k += 1) {
      const [a, b] = [quadro[k], quadro[k + 1]];
      pecas.push(barra(gc, [a[0], a[1], zg + 110], [b[0], b[1], zg + 110], 5));
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 120));
      for (let j = 0; j < n; j += 1) {
        const x = a[0] + ((b[0] - a[0]) * j) / n;
        const y = a[1] + ((b[1] - a[1]) * j) / n;
        pecas.push(barra(gc, [x, y, zg], [x, y, zg + 108], 4));
      }
    }
  } else {
    for (const c of [{ x1: 0, x2: W, y1: 0, y2: t }, { x1: 0, x2: W, y1: L - t, y2: L }, { x1: 0, x2: t, y1: t, y2: L - t }, { x1: W - t, x2: W, y1: t, y2: L - t }]) {
      pecas.push(bloco({ ...cob, tipo: 'platibanda', material: 'parede' }, { ...c, z1: zl, z2: zl + 40 }));
    }
  }
  pecas.push(...terreno({}, { x1: 0, x2: W, y1: 0, y2: L, margem: 150 }));
  const cena = montarCena(pecas.filter(Boolean));
  const manta = medidaDoOrcamento(ctx.orcamento, ['impermeabilizacao-manta']);
  const resumo = [
    linha('medidas', 'Área da laje', `${textoDoNumero(area, 1)} m² (${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m)`),
    linha('medidas', 'Em cima', terraco ? 'terraço com piso e guarda-corpo' : 'laje impermeabilizada, com platibanda'),
    ...(manta !== null ? [linha('orcamento', 'Manta (do orçamento)', `${textoDoNumero(manta, 1)} m²`)] : []),
    linha('estrutura', 'Laje', `${laje.espessura} cm (${laje.texto}, vigotas no vão de ${metros(Math.min(W, L))})`),
    linha('estrutura', 'Vigas de apoio', `${t} × ${viga.altura} cm`),
    linha('estrutura', 'Pilares', `4 de ${p} × ${p} cm nos cantos`),
  ];
  return {
    ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: pe, pavimentos: 1 },
    telhado: { forma: 'laje-plana', areaM2: arred((W * L) / 1e4, 2) }, estrutura: { laje, viga }, temPlanta: false,
    rotuloDaCobertura: 'laje', camadasPossiveis: ['arquitetura', 'estrutura', 'cobertura', 'terreno'], presumidos, resumo,
  };
}

// ───────────────────────── muro ─────────────────────────

function receitaMuro(tipo, completos, ctx) {
  const { modelo, presumido, opcoes } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura']);
  const C = comprimentoMostrado(Math.round(numero(completos.comprimento, 10) * 100), presumidos, 'de muro');
  const H = Math.round(Math.min(400, Math.max(50, numero(completos.altura, 2) * 100)));
  const nPortoes = inteiroEntre(completos.portaoGaragem, 0, 4, 0);
  const camadas = new Set(opcoes.camadas || CAMADAS);
  const comEstrutura = camadas.has('estrutura');
  const t = 15;
  const z = CHAO;
  const cinta = comEstrutura ? 15 : 0;
  const portoes = [];
  for (let k = 0; k < nPortoes; k += 1) {
    const a1 = Math.round(150 + k * 450);
    if (a1 + 300 > C - 50) break;
    portoes.push({ a1, a2: a1 + 300, z1: z, z2: z + Math.min(H, 220) });
  }
  // sem portão de garagem, o desenho mostra um portão de pedestre (o muro quase sempre tem um)
  if (!portoes.length && C >= 400) {
    const a1 = de5(C / 2 - 50);
    portoes.push({ a1, a2: a1 + 100, z1: z, z2: z + Math.min(H, 210), pedestre: true });
    presumidos.push('Portão de pedestre de 1 m só no desenho (o orçamento do muro não conta portão).');
  }
  // pilaretes a cada 3 m (e um de cada lado do portão)
  const posicoes = new Set(eixosDoRetangulo(C, 300).map((x) => Math.min(C - 10, Math.max(10, x))));
  for (const g of portoes) { posicoes.add(g.a1 - 10); posicoes.add(g.a2 + 10); }
  const pilaretes = [...posicoes].filter((x) => !portoes.some((g) => x > g.a1 - 5 && x < g.a2 + 5)).sort((a, b) => a - b)
    .filter((x, i, l) => i === 0 || x - l[i - 1] >= 40);
  const vaos = [...portoes];
  if (comEstrutura) for (const x of pilaretes) vaos.push({ a1: x - 10, a2: x + 10, z1: z, z2: z + H - cinta });
  const pecas = parede({ tipo: 'muro', camada: 'arquitetura', material: 'muro' }, { eixo: 'x', a1: 0, a2: C, t1: 0, t2: t, z1: z, z2: z + H - cinta, vaos });
  for (const g of portoes) pecas.push(bloco({ tipo: 'portao', camada: 'arquitetura', material: 'portao' }, { x1: g.a1, x2: g.a2, y1: t / 2 - 2, y2: t / 2 + 2, z1: z, z2: g.z2 }));
  if (comEstrutura) {
    const est = { camada: 'estrutura', material: 'concreto' };
    for (const x of pilaretes) {
      pecas.push(bloco({ ...est, tipo: 'pilar' }, { x1: x - 10, x2: x + 10, y1: 0, y2: t, z1: z, z2: z + H - cinta }));
      pecas.push(cilindro({ ...est, tipo: 'broca', material: 'concreto-fundacao' }, { x, y: t / 2, raio: 12.5, z1: z - 30 - 150, z2: z - 30, lados: 10 }));
    }
    for (const [a1, a2] of [0, ...portoes.flatMap((g) => [g.a1, g.a2]), C].reduce((acc, x, i, l) => (i % 2 === 0 && i + 1 < l.length ? [...acc, [x, l[i + 1]]] : acc), [])) {
      pecas.push(bloco({ ...est, tipo: 'cinta' }, { x1: a1, x2: a2, y1: 0, y2: t, z1: z + H - cinta, z2: z + H }));
    }
    pecas.push(bloco({ ...est, tipo: 'baldrame', material: 'concreto-fundacao' }, { x1: 0, x2: C, y1: 0, y2: t, z1: z - 30, z2: z }));
  }
  pecas.push(...terreno({}, { x1: 0, x2: C, y1: 0, y2: t, margem: 200 }));
  pecas.push(...gramado({ camada: 'paisagismo' }, { x1: 0, x2: C, y1: -180, y2: 0 }));
  for (let x = 120; x < C - 60; x += 260) pecas.push(...arbusto({ camada: 'paisagismo' }, { x, y: -60, tamanho: 70 }));
  const cena = montarCena(pecas.filter(Boolean));
  const alv = medidaDoOrcamento(ctx.orcamento, ['alvenaria-bloco']);
  const resumo = [
    linha('medidas', 'Muro', `${metros(numero(completos.comprimento, 10) * 100)} de comprimento, ${metros(H)} de altura`),
    ...(nPortoes ? [linha('medidas', 'Portões de garagem', `${nPortoes} de ${metros(300)}`)] : []),
    ...(portoes.some((g) => g.pedestre) ? [linha('medidas', 'Portão de pedestre', `${metros(100)} (só no desenho)`)] : []),
    ...(alv !== null ? [linha('orcamento', 'Alvenaria (do orçamento)', `${textoDoNumero(alv, 1)} m²`)] : []),
    linha('estrutura', 'Pilaretes', `20 × 15 cm, a cada ${metros(300)} no máximo`),
    linha('estrutura', 'Cinta no alto', `${t} × 15 cm`),
    linha('estrutura', 'Baldrame', `${t} × 30 cm, com brocas de 25 cm de diâmetro e 1,5 m embaixo dos pilaretes`),
  ];
  return {
    ...cena, titulo: modelo.nome, tipo, medidas: { largura: C, comprimento: t, peDireito: H, pavimentos: 1 },
    telhado: null, estrutura: { pilaretes: pilaretes.length }, temPlanta: false, rotuloDaCobertura: null,
    camadasPossiveis: ['arquitetura', 'estrutura', 'paisagismo', 'terreno'], presumidos, resumo,
  };
}

// ───────────────────────── cerca, alambrado e curral ─────────────────────────

/** Uma porteira de madeira (quadro com a diagonal) entre a1 e a2 no eixo x. */
function porteira(o, { a1, a2, y, z = CHAO, altura = 140 }) {
  const m = { ...o, tipo: 'porteira', material: 'madeira' };
  const pontos = [[a1 + 5, y, z + 20], [a2 - 5, y, z + 20], [a2 - 5, y, z + altura], [a1 + 5, y, z + altura], [a1 + 5, y, z + 20]];
  return [...trilha(m, pontos, 7), barra(m, [a1 + 5, y, z + 20], [a2 - 5, y, z + altura], 6), barra(m, [a1 + 5, y, z + (20 + altura) / 2], [a2 - 5, y, z + (20 + altura) / 2], 5)].filter(Boolean);
}

function receitaCerca(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['fios']);
  const C = comprimentoMostrado(Math.round(numero(completos.comprimento, 50) * 100), presumidos, 'de cerca');
  const reguas = inteiroEntre(completos.reguas, 0, 8, 0);
  const fios = inteiroEntre(completos.fios, 1, 12, 5);
  const farpado = completos.farpado === true;
  const nPorteiras = inteiroEntre(completos.porteiras, 0, 4, 0);
  const arq = { camada: 'arquitetura' };
  const pecas = [];
  const z = CHAO;
  const portas = [];
  for (let k = 0; k < nPorteiras; k += 1) {
    const a1 = Math.round(C * ((k + 1) / (nPorteiras + 1)) - 150);
    if (a1 > 50 && a1 + 300 < C - 50) portas.push([a1, a1 + 300]);
  }
  const trechos = [];
  let ini = 0;
  for (const [a1, a2] of portas) { trechos.push([ini, a1]); ini = a2; }
  trechos.push([ini, C]);
  const alto = 150;
  for (const [a1, a2] of trechos) {
    const postes = eixosDoRetangulo(a2 - a1, 250).map((x) => a1 + x);
    for (const x of postes) pecas.push(bloco({ ...arq, tipo: 'mourao', material: 'madeira' }, { x1: x - 6, x2: x + 6, y1: -6, y2: 6, z1: z, z2: z + alto }));
    if (reguas > 0) {
      for (let k = 0; k < reguas; k += 1) {
        const zr = z + 25 + ((alto - 40) * k) / Math.max(1, reguas - 1);
        pecas.push(bloco({ ...arq, tipo: 'regua', material: 'madeira' }, { x1: a1, x2: a2, y1: 6, y2: 9, z1: zr, z2: zr + 14 }));
      }
    } else {
      for (let k = 0; k < fios; k += 1) {
        const zf = z + 25 + ((alto - 35) * k) / Math.max(1, fios - 1);
        pecas.push(barra({ ...arq, tipo: 'arame', material: farpado ? 'arame-farpado' : 'arame' }, [a1, 7, zf], [a2, 7, zf], 1.5));
      }
    }
  }
  for (const [a1, a2] of portas) pecas.push(...porteira(arq, { a1, a2, y: 0 }));
  pecas.push(...terreno({}, { x1: 0, x2: C, y1: -10, y2: 10, margem: 250 }));
  pecas.push(...gramado({ camada: 'paisagismo' }, { x1: 0, x2: C, y1: -240, y2: -10 }), ...gramado({ camada: 'paisagismo' }, { x1: 0, x2: C, y1: 10, y2: 240 }));
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Cerca', `${metros(numero(completos.comprimento, 50) * 100)}, ${reguas > 0 ? `${reguas} réguas de madeira` : `${fios} fios de arame${farpado ? ' farpado' : ''}`}`),
    linha('medidas', 'Mourões', `a cada ${metros(250)}, ${metros(alto)} acima do chão`),
    ...(nPorteiras ? [linha('medidas', 'Porteiras', `${nPorteiras} de ${metros(300)}`)] : []),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: C, comprimento: 12, peDireito: alto, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaAlambrado(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura']);
  const C = comprimentoMostrado(Math.round(numero(completos.comprimento, 20) * 100), presumidos, 'de alambrado');
  const H = Math.round(Math.min(400, Math.max(100, numero(completos.altura, 2) * 100)));
  const arq = { camada: 'arquitetura' };
  const z = CHAO;
  const pecas = [bloco({ ...arq, tipo: 'mureta', material: 'bloco' }, { x1: 0, x2: C, y1: -7, y2: 7, z1: z, z2: z + 30 })];
  const portao = completos.portao === true && C >= 300 ? [Math.round(C / 2 - 50), Math.round(C / 2 + 50)] : null;
  const trechos = portao ? [[0, portao[0]], [portao[1], C]] : [[0, C]];
  for (const [a1, a2] of trechos) {
    for (const x of eixosDoRetangulo(a2 - a1, 250).map((q) => a1 + q)) pecas.push(cilindro({ ...arq, tipo: 'poste', material: 'aco' }, { x, y: 0, raio: 3.5, z1: z + 30, z2: z + 30 + H, lados: 8 }));
    pecas.push(barra({ ...arq, tipo: 'tubo', material: 'aco' }, [a1, 0, z + 30 + H], [a2, 0, z + 30 + H], 4));
    pecas.push(bloco({ ...arq, tipo: 'tela', material: 'tela', opacidade: 0.45 }, { x1: a1, x2: a2, y1: 4, y2: 5, z1: z + 30, z2: z + 30 + H - 4 }, ['-y', '+y']));
  }
  if (portao) {
    const m = { ...arq, tipo: 'portao', material: 'aco' };
    pecas.push(...trilha(m, [[portao[0] + 4, 0, z + 35], [portao[1] - 4, 0, z + 35], [portao[1] - 4, 0, z + 30 + H - 20], [portao[0] + 4, 0, z + 30 + H - 20], [portao[0] + 4, 0, z + 35]], 4));
    pecas.push(bloco({ ...arq, tipo: 'tela', material: 'tela', opacidade: 0.45 }, { x1: portao[0] + 6, x2: portao[1] - 6, y1: 4, y2: 5, z1: z + 37, z2: z + 30 + H - 22 }, ['-y', '+y']));
  }
  pecas.push(...terreno({}, { x1: 0, x2: C, y1: -7, y2: 7, margem: 250 }));
  pecas.push(...gramado({ camada: 'paisagismo' }, { x1: 0, x2: C, y1: -240, y2: -7 }), ...gramado({ camada: 'paisagismo' }, { x1: 0, x2: C, y1: 7, y2: 240 }));
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Alambrado', `${metros(numero(completos.comprimento, 20) * 100)}, tela de ${metros(H)}`),
    linha('medidas', 'Postes', `de tubo, a cada ${metros(250)}, numa mureta de ${metros(30)}`),
    ...(portao ? [linha('medidas', 'Portão', `de tela, ${metros(100)}`)] : []),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: C, comprimento: 14, peDireito: H, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaCurral(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const v = variaveis(completos, modelo);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['reguas', 'porteiras']);
  const W = Math.round(Math.max(300, numero(v.larguraC, 10) * 100));
  const L = Math.round(Math.max(300, numero(v.comprimentoC, 15) * 100));
  if (!(numero(completos.largura) > 0 && numero(completos.comprimento) > 0)) presumidos.push(`Medidas pela área: ${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m.`);
  const reguas = inteiroEntre(completos.reguas, 2, 8, 5);
  const nPorteiras = inteiroEntre(completos.porteiras, 0, 3, 1);
  const arq = { camada: 'arquitetura' };
  const z = CHAO;
  const alto = 180;
  const pecas = [bloco({ ...arq, tipo: 'chao', material: 'terra' }, { x1: 0, x2: W, y1: 0, y2: L, z1: z, z2: z + 1 }, ['+z'])];
  const lados = [
    { a: [0, L], b: [W, L], frente: true }, { a: [0, 0], b: [W, 0] }, { a: [0, 0], b: [0, L] }, { a: [W, 0], b: [W, L] },
  ];
  const portas = [];
  for (let k = 0; k < nPorteiras; k += 1) {
    const a1 = Math.round(W * ((k + 1) / (nPorteiras + 1)) - 150);
    if (a1 > 30 && a1 + 300 < W - 30) portas.push([a1, a1 + 300]);
  }
  for (const l of lados) {
    const horizontal = l.a[1] === l.b[1];
    const comp = horizontal ? l.b[0] - l.a[0] : l.b[1] - l.a[1];
    const cortes = l.frente ? portas : [];
    const trechos = [];
    let ini = 0;
    for (const [a1, a2] of cortes) { trechos.push([ini, a1]); ini = a2; }
    trechos.push([ini, comp]);
    for (const [a1, a2] of trechos) {
      for (const s of eixosDoRetangulo(a2 - a1, 200).map((q) => a1 + q)) {
        const [x, y] = horizontal ? [l.a[0] + s, l.a[1]] : [l.a[0], l.a[1] + s];
        pecas.push(cilindro({ ...arq, tipo: 'mourao', material: 'madeira-escura' }, { x, y, raio: 10, z1: z, z2: z + alto + 10, lados: 8 }));
      }
      for (let k = 0; k < reguas; k += 1) {
        const zr = z + 25 + ((alto - 45) * k) / Math.max(1, reguas - 1);
        const c = horizontal ? { x1: l.a[0] + a1, x2: l.a[0] + a2, y1: l.a[1] + (l.frente ? 10 : -14), y2: l.a[1] + (l.frente ? 14 : -10) } : { x1: l.a[0] + (l.a[0] === 0 ? -14 : 10), x2: l.a[0] + (l.a[0] === 0 ? -10 : 14), y1: l.a[1] + a1, y2: l.a[1] + a2 };
        pecas.push(bloco({ ...arq, tipo: 'regua', material: 'madeira' }, { ...c, z1: zr, z2: zr + 15 }));
      }
    }
  }
  for (const [a1, a2] of portas) pecas.push(...porteira(arq, { a1, a2, y: L + 20, altura: alto - 20 }));
  const itens = [];
  if (completos.cocho === true) {
    const cc = Math.round(Math.min(W - 60, Math.max(100, numero(completos.cochoComprimento, 6) * 100)));
    const x1 = Math.round((W - cc) / 2);
    pecas.push(bloco({ ...arq, tipo: 'cocho', material: 'concreto' }, { x1, x2: x1 + cc, y1: 30, y2: 100, z1: z, z2: z + 60 }));
    pecas.push(bloco({ ...arq, tipo: 'cocho', material: 'terra' }, { x1: x1 + 8, x2: x1 + cc - 8, y1: 38, y2: 92, z1: z + 60, z2: z + 61 }, ['+z']));
    if (completos.cochoCoberto === true) {
      const cob = { camada: 'cobertura' };
      for (const [x, y] of [[x1 - 20, 10], [x1 + cc + 10, 10], [x1 - 20, 180], [x1 + cc + 10, 180]]) pecas.push(bloco({ ...cob, tipo: 'pilar', material: 'madeira-escura' }, { x1: x, x2: x + 10, y1: y, y2: y + 10, z1: z, z2: 240 }));
      pecas.push(...telhado({ ...cob, tipo: 'telhado', material: 'telha-fibrocimento' }, { forma: 'uma-agua', x1: x1 - 20, x2: x1 + cc + 20, y1: 10, y2: 190, z: 240, inclinacao: 0.15, beiral: 20, cumeeira: 'x' }).pecas);
    }
    itens.push(`cocho de ${metros(cc)}${completos.cochoCoberto === true ? ', coberto' : ''}`);
  }
  if (completos.brete === true) {
    const bc = Math.round(Math.min(1200, Math.max(300, numero(completos.breteComprimento, 6) * 100)));
    for (const y of [L - 160, L - 70]) {
      for (const s of eixosDoRetangulo(bc, 150)) pecas.push(cilindro({ ...arq, tipo: 'mourao', material: 'madeira-escura' }, { x: W + s, y, raio: 9, z1: z, z2: z + alto, lados: 8 }));
      for (let k = 0; k < 4; k += 1) {
        const zr = z + 30 + k * 40;
        pecas.push(bloco({ ...arq, tipo: 'regua', material: 'madeira' }, { x1: W, x2: W + bc, y1: y - 2, y2: y + 2, z1: zr, z2: zr + 15 }));
      }
    }
    itens.push(`brete de ${metros(bc)}`);
  }
  const extra = completos.brete === true ? Math.round(Math.min(1200, Math.max(300, numero(completos.breteComprimento, 6) * 100))) : 0;
  pecas.push(...terreno({}, { x1: -20, x2: W + 20 + extra, y1: -20, y2: L + 40, margem: 250 }));
  pecas.push(...arvore({ camada: 'paisagismo' }, { x: -150, y: -150 }));
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Curral', `${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m, ${reguas} réguas`),
    linha('medidas', 'Porteiras', `${portas.length} de ${metros(300)}`),
    ...(itens.length ? [linha('medidas', 'Também', itens.join('; '))] : []),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: alto, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: completos.cochoCoberto === true && completos.cocho === true ? 'telhado' : null, presumidos, resumo };
}

// ───────────────────────── calçada ─────────────────────────

function receitaCalcada(tipo, completos, ctx) {
  const { modelo } = ctx;
  const presumidos = [];
  const area = Math.max(1, numero(completos.area, 15));
  let larg = numero(completos.largura) * 100;
  let comp = numero(completos.comprimento) * 100;
  if (!(larg > 0)) larg = comp > 0 ? (area * 1e4) / comp : 150;
  if (!(comp > 0)) comp = (area * 1e4) / larg;
  larg = Math.round(Math.min(800, Math.max(60, larg)));
  comp = Math.round(comp);
  if (!(numero(completos.largura) > 0)) presumidos.push(`Largura de ${metros(larg)}${numero(completos.comprimento) > 0 ? ', pela área e pelo comprimento' : ' (a comum)'}.`);
  const C = comprimentoMostrado(comp, presumidos, 'de calçada');
  const inter = completos.intertravado === true;
  const arq = { camada: 'arquitetura' };
  const pecas = [];
  if (inter) {
    const p = 50;
    for (let x = 0; x < C; x += p) {
      for (let y = 0; y < larg; y += p) {
        const par = (Math.round(x / p) + Math.round(y / p)) % 2 === 0;
        pecas.push(bloco({ ...arq, tipo: 'piso', material: par ? 'intertravado' : 'intertravado-2', contorno: false }, { x1: x, x2: Math.min(C, x + p), y1: y, y2: Math.min(larg, y + p), z1: -8, z2: 0 }));
      }
    }
  } else {
    for (let x = 0; x < C; x += 150) pecas.push(bloco({ ...arq, tipo: 'piso', material: 'piso-concreto' }, { x1: x, x2: Math.min(C, x + 149), y1: 0, y2: larg, z1: -8, z2: 0 }));
  }
  pecas.push(bloco({ ...arq, tipo: 'meio-fio', material: 'meio-fio' }, { x1: 0, x2: C, y1: larg, y2: larg + 15, z1: -25, z2: 0 }));
  pecas.push(bloco({ camada: 'terreno', tipo: 'rua', material: 'asfalto', contorno: false }, { x1: -100, x2: C + 100, y1: larg + 15, y2: larg + 400, z1: -30, z2: -15 }));
  pecas.push(bloco({ camada: 'estrutura', tipo: 'base', material: 'brita' }, { x1: 0, x2: C, y1: 0, y2: larg, z1: -16, z2: -8 }, ['-x', '+x', '-y', '+y']));
  pecas.push(...parede({ camada: 'paisagismo', tipo: 'muro', material: 'muro' }, { eixo: 'x', a1: -100, a2: C + 100, t1: -15, t2: 0, z1: -8, z2: 180 }));
  pecas.push(bloco({ camada: 'terreno', tipo: 'terreno', material: 'terreno', contorno: false }, { x1: -100, x2: 0, y1: 0, y2: larg + 15, z1: -30, z2: -8 }, ['+z']));
  pecas.push(bloco({ camada: 'terreno', tipo: 'terreno', material: 'terreno', contorno: false }, { x1: C, x2: C + 100, y1: 0, y2: larg + 15, z1: -30, z2: -8 }, ['+z']));
  for (let x = 200; x < C - 100; x += 500) pecas.push(...arvore({ camada: 'paisagismo' }, { x, y: larg - 60, z: 0, altura: 380, copa: 150 }));
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Calçada', `${metros(comp)} × ${metros(larg)} (${textoDoNumero(area, 1)} m²)`),
    linha('medidas', 'Piso', inter ? 'intertravado (bloquete)' : 'concreto, com junta a cada 1,5 m'),
    linha('medidas', 'Meio-fio', `${metros(comp)}`),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: C, comprimento: larg, peDireito: 0, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

// ───────────────────────── cobertura (telhado de madeira) ─────────────────────────

function receitaCobertura(tipo, completos, ctx) {
  const { modelo, presumido, opcoes } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['aguas']);
  const area = Math.max(6, numero(completos.area, 80));
  const aguas = inteiroEntre(completos.aguas, 1, 8, 2);
  const forma = aguas === 1 ? 'uma-agua' : (aguas === 2 ? 'duas-aguas' : 'quatro-aguas');
  const T = TELHAS.ceramica;
  const i = T.inclinacao;
  const b = 60;
  // o retângulo da casa: (W + 2b)(1,3 W + 2b) × √(1 + i²) = a área do telhado
  const A = (area * 1e4) / Math.hypot(1, i);
  const qa = 1.3;
  const qb = 2 * b * (1 + 1.3);
  const qc = 4 * b * b - A;
  const W = Math.max(250, de5((-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa)));
  const L = Math.max(250, de5(W * 1.3));
  presumidos.push(`Casa de ${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m embaixo do telhado, pela área (beiral de ${metros(b)}); telha cerâmica.`);
  const camadas = new Set(opcoes.camadas || CAMADAS);
  const comEstrutura = camadas.has('estrutura');
  const pe = 280;
  const pecas = comodoAberto({ camada: 'arquitetura' }, {
    W, L, pe, altas: ['fundo', 'esquerda', 'frente', 'direita'],
    vaos: { frente: [{ a1: Math.round(W * 0.3) - 45, a2: Math.round(W * 0.3) + 45, z1: 0, z2: 210 }, { a1: Math.round(W * 0.7) - 60, a2: Math.round(W * 0.7) + 60, z1: 100, z2: 220 }], direita: [{ a1: Math.round(L / 2) - 60, a2: Math.round(L / 2) + 60, z1: 100, z2: 220 }] },
  });
  const ponta = 10;
  const pilha = 23; // banzo, terça e caibro embaixo da telha
  const z0 = pe;
  const zTelha = z0 + ponta + pilha;
  const tel = telhado({ tipo: 'telhado', camada: 'cobertura', material: T.material }, {
    forma, x1: 0, x2: W, y1: 0, y2: L, z: zTelha, inclinacao: i, beiral: b, cumeeira: forma === 'uma-agua' ? 'x' : 'y', oitao: { material: 'parede', cor: null }, testeira: 8,
  });
  pecas.push(...tel.pecas);
  // o madeiramento (estrutura): tesouras, terças e caibros
  const mad = { camada: 'estrutura', material: 'madeira' };
  const terc = espacamentoDasTercas('ceramica', W / 2);
  if (comEstrutura) {
    if (forma === 'uma-agua') {
      // cai para a frente: terças em x, apoiadas nas paredes dos lados; caibros em y
      const zDe = (y) => zTelha - pilha + 6 + (L - y) * i;
      const n = Math.max(2, Math.ceil(L / 150) + 1);
      for (let k = 0; k < n; k += 1) {
        const y = Math.round(10 + ((L - 20) * k) / (n - 1));
        pecas.push(barra({ ...mad, tipo: 'terca', nivel: 1 }, [-b, y, zDe(y)], [W + b, y, zDe(y)], 12));
      }
      for (let x = 0; x <= W; x += 50) pecas.push(barra({ ...mad, tipo: 'caibro', nivel: 1 }, [x, -b, zDe(-b) + 9], [x, L + b, zDe(L + b) + 9], 6));
    } else {
      const meio = W / 2;
      const zDe = (x) => z0 + ponta + Math.min(x, W - x) * i;
      const r1 = forma === 'quatro-aguas' ? meio : 0;
      const r2 = forma === 'quatro-aguas' ? Math.max(meio, L - meio) : L;
      const nT = Math.max(2, Math.ceil((r2 - r1) / 250) + 1);
      for (let k = 0; k < nT; k += 1) {
        const y = Math.round(r1 + ((r2 - r1) * k) / (nT - 1));
        pecas.push(...tesoura({ ...mad, tipo: 'tesoura' }, { W, y: Math.min(L - 5, Math.max(5, y)), zBase: z0, ponta, inclinacao: i, secao: 8 }));
      }
      // terças: nas duas águas (na de quatro águas, em volta)
      for (let k = 0; k < terc.porAgua; k += 1) {
        const d = Math.round(10 + ((meio - 25) * k) / Math.max(1, terc.porAgua - 1));
        const z = zDe(d) + 10;
        if (forma === 'quatro-aguas') {
          const anel = [[d, d], [W - d, d], [W - d, L - d], [d, L - d], [d, d]];
          if (L - 2 * d > 0) pecas.push(...trilha({ ...mad, tipo: 'terca', nivel: 1 }, anel.map(([x, y]) => [x, y, z]), 10));
        } else {
          for (const x of [d, W - d]) pecas.push(bloco({ ...mad, tipo: 'terca', nivel: 1 }, { x1: x - 4, x2: x + 4, y1: -b, y2: L + b, z1: arred(z - 6, 1), z2: arred(z + 6, 1) }));
        }
      }
      if (forma === 'duas-aguas') {
        for (let y = -b + 5; y <= L + b - 5; y += 50) {
          for (const lado of [-1, 1]) {
            const xa = lado < 0 ? -b : W + b;
            pecas.push(barra({ ...mad, tipo: 'caibro', nivel: 1 }, [xa, y, zDe(0) - b * i + 19], [meio, y, zDe(meio) + 19], 6));
          }
        }
      } else {
        for (const [xa, ya] of [[0, 0], [W, 0], [0, L], [W, L]]) pecas.push(barra({ ...mad, tipo: 'espigao', nivel: 1 }, [xa, ya, zDe(0) + 16], [meio, ya === 0 ? meio : L - meio, zDe(meio) + 16], 8));
      }
    }
  }
  pecas.push(...terreno({}, { x1: 0, x2: W, y1: 0, y2: L, margem: 150 }));
  const cena = montarCena(pecas.filter(Boolean));
  const orc = numerosDoOrcamento(ctx.orcamento);
  const resumo = [
    linha('medidas', 'Telhado', `${textoDoNumero(area, 1)} m², ${{ 'uma-agua': 'uma água', 'duas-aguas': 'duas águas', 'quatro-aguas': aguas > 4 ? `${aguas} águas (o desenho mostra quatro)` : `${aguas} águas` }[forma]}, inclinação ${porcento(i)}`),
    ...(completos.troca === true ? [linha('medidas', 'Antes', 'tirar o telhado antigo')] : []),
    ...(orc.areaDoTelhadoM2 !== null ? [linha('orcamento', 'Telhamento (do orçamento)', `${textoDoNumero(orc.areaDoTelhadoM2, 1)} m²`)] : []),
    linha('estrutura', 'Madeiramento', forma === 'uma-agua' ? `terças a cada ${metros(150)} e caibros a cada ${metros(50)}` : `tesouras a cada ${metros(250)}, terças a cada ${metros(terc.espacamento)}, caibros a cada ${metros(50)}`),
  ];
  return {
    ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: pe, pavimentos: 1 },
    telhado: { forma, telha: 'ceramica', inclinacao: i, areaM2: tel.areaM2 }, estrutura: { tercas: terc }, temPlanta: false,
    rotuloDaCobertura: 'telhado', camadasPossiveis: ['arquitetura', 'estrutura', 'cobertura', 'terreno'], presumidos, resumo,
  };
}

// ───────────────────────── fossa e sumidouro ─────────────────────────

function receitaFossa(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const v = variaveis(completos, modelo);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['comprimento']);
  const pessoas = inteiroEntre(completos.pessoas, 1, 60, 5);
  const areaFossa = Math.max(1, numero(v.areaFossa, 1.5 + 0.3 * pessoas));
  const dist = Math.round(Math.min(1500, Math.max(300, numero(completos.comprimento, 10) * 100)));
  if (numero(completos.comprimento, 10) * 100 > 1500) presumidos.push(`O desenho põe a fossa a ${metros(1500)} da casa (a ligação do orçamento é a da medida).`);
  presumidos.push('A casa do desenho é só para mostrar de onde sai o esgoto.');
  const fundura = 250; // a escavação do orçamento: área × 2,5 m
  const raio = Math.round(Math.sqrt((areaFossa / 2) / Math.PI) * 100);
  const pecas = comodoAberto({ camada: 'arquitetura' }, { x0: 0, y0: -700, W: 600, L: 700, pe: 280, altas: ['fundo', 'esquerda', 'frente', 'direita'] });
  const ex = 300;
  const yFossa = dist;
  const ySumi = dist + 2 * raio + 150;
  // a fossa é a obra: os anéis ficam na arquitetura, e o terreno em volta fica meio transparente para eles aparecerem
  const est = { camada: 'arquitetura', material: 'concreto' };
  for (const [y, nome] of [[yFossa, 'fossa'], [ySumi, 'sumidouro']]) {
    pecas.push(cilindro({ ...est, tipo: nome }, { x: ex, y, raio, z1: CHAO - fundura, z2: CHAO - 2, lados: 14, tampa: false }));
    pecas.push(cilindro({ camada: 'arquitetura', tipo: 'tampa', material: 'concreto-claro' }, { x: ex, y, raio: raio + 10, z1: CHAO, z2: CHAO + 6, lados: 14 }));
  }
  const ins = { camada: 'instalacoes', tipo: 'cano', material: 'esgoto', contorno: false };
  const zc = CHAO - 40;
  pecas.push(...trilha(ins, [[ex, 0, -20], [ex, 0, zc], [ex, 120, zc - 2], [ex, yFossa - raio, zc - 2 - (yFossa - raio - 120) * 0.02]], 10));
  pecas.push(barra(ins, [ex, yFossa + raio, zc - 20], [ex, ySumi - raio, zc - 25], 10));
  pecas.push(bloco({ camada: 'arquitetura', tipo: 'caixa', material: 'concreto-claro' }, { x1: ex - 30, x2: ex + 30, y1: 90, y2: 150, z1: CHAO, z2: CHAO + 4 }));
  pecas.push(bloco({ camada: 'terreno', tipo: 'terreno', material: 'terreno', contorno: false, opacidade: 0.5 }, { x1: -200, x2: 800, y1: 0, y2: ySumi + raio + 200, z1: CHAO - 30, z2: CHAO }, ['+z', '+y', '-x', '+x']));
  pecas.push(...gramado({ camada: 'paisagismo' }, { x1: -200, x2: 0, y1: -700, y2: 0 }), ...gramado({ camada: 'paisagismo' }, { x1: 600, x2: 800, y1: -700, y2: 0 }));
  pecas.push(...arvore({ camada: 'paisagismo' }, { x: 700, y: -500 }));
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Para', `${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'}, a ${metros(numero(completos.comprimento, 10) * 100)} da casa`),
    linha('orcamento', 'Fossa e sumidouro (do orçamento)', `${textoDoNumero(areaFossa, 1)} m² de fundo, ${metros(fundura)} de fundura`),
    linha('estrutura', 'Fossa e sumidouro', `anéis de concreto de ${metros(2 * raio)} de diâmetro, ${metros(fundura)} de fundura cada`),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: 600, comprimento: ySumi, peDireito: fundura, pavimentos: 1 }, telhado: null, estrutura: { raio, fundura }, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

// ───────────────────────── reformas e acabamentos (o que a obra mexe, em destaque) ─────────────────────────

/** O que cada superfície pede no orçamento (os serviços das etapas): piso, parede, teto, elétrica, água. */
function superficiesDaReforma(servicos) {
  const tem = (...l) => l.some((x) => servicos.has(x));
  return {
    piso: tem('contrapiso', 'piso-ceramico', 'piso-externo'),
    parede: tem('revestimento-parede', 'pintura-interna', 'reboco-interno'),
    azulejo: tem('revestimento-parede'),
    pintura: tem('pintura-interna'),
    teto: tem('forro', 'pintura-interna'),
    eletrica: tem('eletrica-fiacao', 'eletrica-tubulacao', 'quadro-eletrico'),
    agua: tem('hidraulica-tubulacao'),
    loucas: tem('loucas-banheiro'),
    box: tem('box-banheiro'),
    bancada: tem('bancada-granito'),
    pia: tem('cuba-cozinha', 'pia-cozinha'),
    tanque: tem('tanque'),
    portas: tem('portas'),
  };
}

/** Os nomes do que está em destaque, para o resumo. */
function textoDoDestaque(s) {
  const l = [];
  if (s.piso) l.push('piso');
  if (s.parede) l.push(s.azulejo && !s.pintura ? 'azulejo das paredes' : (s.azulejo ? 'paredes (azulejo e pintura)' : 'paredes'));
  if (s.teto) l.push('teto');
  if (s.portas) l.push('portas');
  if (!l.length) return 'nada no piso, nas paredes e no teto';
  return l.length === 1 ? l[0] : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`;
}

/** Vaso sanitário encostado na parede do fundo (y = y0). */
function vaso(o, x, y0) {
  return [
    bloco({ ...o, tipo: 'vaso', material: 'louca' }, { x1: x - 18, x2: x + 18, y1: y0 + 18, y2: y0 + 65, z1: 0, z2: 40 }),
    bloco({ ...o, tipo: 'vaso', material: 'louca' }, { x1: x - 20, x2: x + 20, y1: y0, y2: y0 + 18, z1: 0, z2: 80 }),
  ].filter(Boolean);
}

/** Bancada com cuba (y0..y0+fundo encostada no fundo), de x1 a x2. */
function bancadaComCuba(o, { x1, x2, y0, fundo = 60, comArmario = true }) {
  const pecas = [];
  if (comArmario) pecas.push(bloco({ ...o, tipo: 'armario', material: 'armario' }, { x1, x2, y1: y0, y2: y0 + fundo - 3, z1: 0, z2: 87 }));
  pecas.push(bloco({ ...o, tipo: 'bancada', material: 'granito' }, { x1, x2, y1: y0, y2: y0 + fundo, z1: comArmario ? 87 : 82, z2: comArmario ? 90 : 85 }));
  const c = Math.min(x2 - 30, x1 + 30 + Math.min(80, (x2 - x1) / 3));
  pecas.push(bloco({ ...o, tipo: 'cuba', material: 'inox' }, { x1: c - 25, x2: c + 25, y1: y0 + 12, y2: y0 + fundo - 12, z1: comArmario ? 90 : 85, z2: (comArmario ? 90 : 85) + 0.5 }, ['+z']));
  return pecas.filter(Boolean);
}

/** Pontos de elétrica e de água nas paredes do fundo e da esquerda, com a linha passando no alto. */
function linhasNasParedes({ x0 = 0, y0 = 0, W, L, pe, pontos, material, altura = 30, secao = 5, deCima = true }) {
  const pecas = [];
  const ins = { camada: 'instalacoes', tipo: 'linha', contorno: false, material };
  const zt = deCima ? pe - 15 : 20;
  const yF = y0 + 19;
  const xE = x0 + 19;
  const ate = Math.max(...pontos.filter((p) => p.parede === 'fundo').map((p) => p.a), x0 + 60);
  const ateY = Math.max(...pontos.filter((p) => p.parede === 'esquerda').map((p) => p.a), y0 + 60);
  pecas.push(...trilha(ins, [[ate, yF, zt], [xE, yF, zt], [xE, ateY, zt]], secao));
  for (const p of pontos) {
    const z = p.z ?? altura;
    const [x, y] = p.parede === 'fundo' ? [p.a, yF] : [xE, p.a];
    pecas.push(barra(ins, [x, y, zt], [x, y, z], secao));
    const c = p.parede === 'fundo' ? { x1: x - 6, x2: x + 6, y1: y0 + 15, y2: y0 + 20 } : { x1: x0 + 15, x2: x0 + 20, y1: y - 6, y2: y + 6 };
    pecas.push(bloco({ ...ins, tipo: 'ponto', material: p.material || material }, { ...c, z1: z - 6, z2: z + 6 }));
  }
  return pecas.filter(Boolean);
}

/** Onde ficam n pontos nas paredes do fundo e da esquerda (longe dos cantos). */
function pontosNasParedes(n, { x0 = 0, y0 = 0, W, L }) {
  const fundo = Math.max(1, Math.round((n * W) / (W + L)));
  const esquerda = Math.max(0, n - fundo);
  const out = [];
  for (let k = 0; k < fundo; k += 1) out.push({ parede: 'fundo', a: Math.round(x0 + 60 + ((W - 120) * (k + 0.5)) / fundo) });
  for (let k = 0; k < esquerda; k += 1) out.push({ parede: 'esquerda', a: Math.round(y0 + 60 + ((L - 120) * (k + 0.5)) / esquerda) });
  return out;
}

function forroEmDestaque(o, { x1, x2, y1, y2, pe }) {
  return bloco({ ...o, camada: 'cobertura', tipo: 'forro', material: 'destaque-teto', opacidade: 0.45 }, { x1, x2, y1, y2, z1: pe, z2: pe + 4 });
}

function receitaReformaDeComodo(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const banheiro = tipo === 'reforma-banheiro';
  const v = variaveis(completos, modelo);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['peDireito']);
  const area = Math.max(1.5, numero(completos.area, banheiro ? 4 : 9));
  const { W, L } = ladosPelaArea(area, 1.3, 120);
  presumidos.push(`${banheiro ? 'Banheiro' : 'Cozinha'} de ${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m, pela área.`);
  const pe = Math.round(Math.min(350, Math.max(220, numero(completos.peDireito, 2.7) * 100)));
  const s = superficiesDaReforma(servicosDoOrcamento(ctx.orcamento));
  const par = s.parede ? 'destaque-parede' : 'parede';
  const arq = { camada: 'arquitetura' };
  const pecas = comodoAberto(arq, { W, L, pe, materiais: { piso: s.piso ? 'destaque-piso' : 'piso', fundo: par, esquerda: par, frente: par, direita: par } });
  if (s.teto) pecas.push(forroEmDestaque(arq, { x1: 0, x2: W, y1: 0, y2: L, pe }));
  const pontosDeAgua = [];
  if (banheiro) {
    if (s.loucas) {
      pecas.push(...vaso(arq, 60, 15));
      const bx2 = Math.min(L - 30, 15 + 60 + 70);
      pecas.push(...bancadaComCuba(arq, { x1: 15, x2: 70, y0: bx2 - 70, fundo: 55, comArmario: false }).map((p) => p));
      pontosDeAgua.push({ parede: 'fundo', a: 60, z: 25 }, { parede: 'esquerda', a: bx2 - 35, z: 60 });
    }
    if (s.box && W >= 160) {
      const bx = W - 95;
      const vid = { ...arq, tipo: 'box', material: 'vidro' };
      pecas.push(bloco(vid, { x1: bx, x2: W - 15, y1: 100, y2: 102, z1: 0, z2: 190 }));
      pecas.push(bloco(vid, { x1: bx, x2: bx + 2, y1: 15, y2: 100, z1: 0, z2: 190 }));
      pecas.push(bloco({ ...arq, tipo: 'chuveiro', material: 'inox' }, { x1: bx + 40, x2: bx + 55, y1: 15, y2: 40, z1: 200, z2: 205 }));
      pontosDeAgua.push({ parede: 'fundo', a: bx + 47, z: 200 });
    }
  } else {
    const bm = Math.round(Math.min(W - 30, Math.max(120, numero(v.bancadaM, 2) * 100)));
    if (s.bancada || s.pia) pecas.push(...bancadaComCuba(arq, { x1: 15, x2: 15 + bm, y0: 15 }));
    pontosDeAgua.push({ parede: 'fundo', a: 15 + Math.min(bm - 30, 30 + Math.min(80, bm / 3)), z: 60 });
  }
  if (s.agua && pontosDeAgua.length) pecas.push(...linhasNasParedes({ W, L, pe, pontos: pontosDeAgua, material: 'agua-fria', secao: 5 }));
  if (s.eletrica) {
    const n = banheiro ? 3 : 6;
    const pts = pontosNasParedes(n, { W, L }).map((p, k) => ({ ...p, a: p.a + 15, z: k % 3 === 2 ? 110 : (banheiro ? 120 : 110) }));
    pecas.push(...linhasNasParedes({ W, L, pe, pontos: pts, material: 'eletroduto', secao: 4 }));
  }
  const cena = montarCena(pecas.filter(Boolean));
  const orc = ctx.orcamento;
  const m2 = (servicos, rotulo) => { const m = medidaDoOrcamento(orc, servicos); return m !== null && m > 0 ? [linha('orcamento', `${rotulo} (do orçamento)`, `${textoDoNumero(m, 1)} m²`)] : []; };
  const resumo = [
    linha('medidas', 'Cômodo', `${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m (${textoDoNumero(area, 1)} m²), ${metros(pe)} de altura`),
    linha('medidas', 'Em destaque', `${textoDoDestaque(s)} (o que o orçamento tem)`),
    ...m2(['revestimento-parede'], 'Azulejo das paredes'),
    ...m2(['piso-ceramico'], 'Piso'),
    ...m2(['forro'], 'Forro'),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: pe, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: s.teto ? 'teto' : null, superficies: s, presumidos, resumo };
}

function receitaApartamento(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const reforma = tipo === 'apartamento-reforma';
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['quartos', 'banheiros', 'peDireito']);
  const area = Math.max(20, numero(completos.area, 60));
  const q = inteiroEntre(completos.quartos, 0, 5, 2);
  const b = inteiroEntre(completos.banheiros, 1, 4, 1);
  const { W, L } = ladosPelaArea(area, 1.4, 500);
  presumidos.push(`Apartamento de ${textoDoNumero(W / 100)} × ${textoDoNumero(L / 100)} m pela área, com os cômodos em faixas (não é a planta de verdade).`);
  const pe = Math.round(Math.min(350, Math.max(230, numero(completos.peDireito, 2.6) * 100)));
  const s = superficiesDaReforma(servicosDoOrcamento(ctx.orcamento));
  // o que fica em destaque em cada cômodo (pelas escolhas da obra)
  const sim = (c) => completos[c] === true;
  const pisoEm = (tipoDoComodo) => {
    if (!s.piso) return false;
    if (!reforma) return true;
    if (sim('trocaPiso')) return true;
    return (tipoDoComodo === 'banheiro' && sim('reformaBanheiro')) || (tipoDoComodo === 'cozinha' && sim('reformaCozinha'));
  };
  const paredeEm = (tipoDoComodo) => {
    if (s.pintura) return true;
    if (!s.azulejo) return false;
    if (!reforma) return tipoDoComodo === 'banheiro' || tipoDoComodo === 'cozinha';
    return (tipoDoComodo === 'banheiro' && sim('reformaBanheiro')) || (tipoDoComodo === 'cozinha' && sim('reformaCozinha'));
  };
  const Lb = Math.round(L * 0.48);
  const unidades = 2 * q + b;
  const u = W / Math.max(1, unidades);
  const comodos = [];
  let x = 0;
  for (let k = 0; k < q; k += 1) { comodos.push({ tipo: 'quarto', x1: Math.round(x), x2: Math.round(x + 2 * u), y1: 0, y2: Lb }); x += 2 * u; }
  for (let k = 0; k < b; k += 1) { comodos.push({ tipo: 'banheiro', x1: Math.round(x), x2: Math.round(x + u), y1: 0, y2: Lb }); x += u; }
  const xs = Math.round(W * 0.6);
  comodos.push({ tipo: 'sala', x1: 0, x2: xs, y1: Lb, y2: L }, { tipo: 'cozinha', x1: xs, x2: W, y1: Lb, y2: L });
  if (comodos.length) comodos[q + b - 1 >= 0 ? q + b - 1 : 0].x2 = W;
  const arq = { camada: 'arquitetura' };
  const pecas = [];
  for (const c of comodos) pecas.push(bloco({ ...arq, tipo: 'piso', material: pisoEm(c.tipo) ? 'destaque-piso' : 'piso' }, { x1: c.x1, x2: c.x2, y1: c.y1, y2: c.y2, z1: CHAO, z2: 0 }));
  const t = 15;
  const ti = 10;
  const parDe = (tipos) => (tipos.some((tp) => paredeEm(tp)) ? 'destaque-parede' : 'parede');
  // paredes de fora: fundo e esquerda inteiras; frente e direita baixas
  const tiposDoFundo = comodos.filter((c) => c.y1 === 0).map((c) => c.tipo);
  pecas.push(...parede({ ...arq, tipo: 'parede', material: parDe(tiposDoFundo) }, { eixo: 'x', a1: 0, a2: W, t1: 0, t2: t, z1: 0, z2: pe }));
  pecas.push(...parede({ ...arq, tipo: 'parede', material: parDe(['quarto', 'sala']) }, { eixo: 'y', a1: t, a2: L - t, t1: 0, t2: t, z1: 0, z2: pe }));
  pecas.push(...parede({ ...arq, tipo: 'parede', material: parDe(['sala', 'cozinha']) }, { eixo: 'x', a1: 0, a2: W, t1: L - t, t2: L, z1: 0, z2: 25 }));
  pecas.push(...parede({ ...arq, tipo: 'parede', material: parDe(['cozinha', 'banheiro']) }, { eixo: 'y', a1: t, a2: L - t, t1: W - t, t2: W, z1: 0, z2: 25 }));
  // a parede do meio (com uma porta para cada cômodo do fundo) e as divisórias
  const portas = comodos.filter((c) => c.y1 === 0).map((c) => {
    const m = Math.round((c.x1 + c.x2) / 2);
    return { a1: m - 40, a2: m + 40, z1: 0, z2: 210 };
  });
  pecas.push(...parede({ ...arq, tipo: 'parede', material: parDe(comodos.map((c) => c.tipo)) }, { eixo: 'x', a1: t, a2: W - t, t1: Lb - ti / 2, t2: Lb + ti / 2, z1: 0, z2: pe, vaos: portas }));
  for (const c of comodos.filter((cc) => cc.y1 === 0 && cc.x2 < W)) {
    const vizinho = comodos.find((cc) => cc.y1 === 0 && cc.x1 === c.x2);
    pecas.push(...parede({ ...arq, tipo: 'parede', material: parDe([c.tipo, vizinho ? vizinho.tipo : c.tipo]) }, { eixo: 'y', a1: t, a2: Lb - ti / 2, t1: c.x2 - ti / 2, t2: c.x2 + ti / 2, z1: 0, z2: pe }));
  }
  pecas.push(...parede({ ...arq, tipo: 'parede', material: parDe(['sala', 'cozinha']) }, { eixo: 'y', a1: Lb + ti / 2, a2: L - t, t1: xs - ti / 2, t2: xs + ti / 2, z1: 0, z2: pe, vaos: [{ a1: Math.round((Lb + L) / 2) - 60, a2: Math.round((Lb + L) / 2) + 60, z1: 0, z2: 210 }] }));
  // portas (em destaque quando a obra troca ou põe as portas)
  if (s.portas) for (const p of portas) pecas.push(bloco({ ...arq, tipo: 'porta', material: 'destaque-porta' }, { x1: p.a1, x2: p.a2, y1: Lb - 2, y2: Lb + 2, z1: 0, z2: 210 }));
  // louças, bancada e tanque
  for (const c of comodos.filter((cc) => cc.tipo === 'banheiro')) {
    if (s.loucas || !reforma) pecas.push(...vaso(arq, Math.round(c.x1 + Math.min(45, (c.x2 - c.x1) / 2)), t));
    if (s.box && c.x2 - c.x1 >= 150) {
      const vid = { ...arq, tipo: 'box', material: 'vidro' };
      pecas.push(bloco(vid, { x1: c.x2 - 95, x2: c.x2 - ti / 2, y1: 100, y2: 102, z1: 0, z2: 190 }));
      pecas.push(bloco(vid, { x1: c.x2 - 95, x2: c.x2 - 93, y1: t, y2: 100, z1: 0, z2: 190 }));
    }
  }
  const coz = comodos.find((c) => c.tipo === 'cozinha');
  if (coz && (s.bancada || s.pia)) pecas.push(...bancadaComCuba(arq, { x1: coz.x1 + ti, x2: Math.min(coz.x2 - t, coz.x1 + ti + 220), y0: Lb + ti / 2 }));
  if (coz && s.tanque) pecas.push(bloco({ ...arq, tipo: 'tanque', material: 'louca' }, { x1: coz.x2 - t - 60, x2: coz.x2 - t, y1: Lb + ti / 2, y2: Lb + ti / 2 + 55, z1: 0, z2: 85 }));
  if (s.teto) pecas.push(forroEmDestaque(arq, { x1: 0, x2: W, y1: 0, y2: L, pe }));
  if (s.eletrica) {
    const n = Math.min(12, Math.max(4, Math.round(area / 8)));
    pecas.push(...linhasNasParedes({ W, L, pe, pontos: pontosNasParedes(n, { W, L }).map((p, k) => ({ ...p, z: k % 3 === 2 ? 110 : 30 })), material: 'eletroduto', secao: 4 }));
  }
  const cena = montarCena(pecas.filter(Boolean));
  const m2 = (servicos, rotulo) => { const m = medidaDoOrcamento(ctx.orcamento, servicos); return m !== null && m > 0 ? [linha('orcamento', `${rotulo} (do orçamento)`, `${textoDoNumero(m, 1)} m²`)] : []; };
  const resumo = [
    linha('medidas', 'Apartamento', `${textoDoNumero(area, 0)} m², ${q} ${q === 1 ? 'quarto' : 'quartos'} e ${b} ${b === 1 ? 'banheiro' : 'banheiros'}`),
    linha('medidas', 'Em destaque', `${textoDoDestaque(s)} (o que o orçamento tem)`),
    ...m2(['piso-ceramico'], 'Piso'),
    ...m2(['revestimento-parede'], 'Azulejo'),
    ...m2(['pintura-interna'], 'Pintura'),
    ...m2(['forro'], 'Forro'),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: pe, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: s.teto ? 'teto' : null, superficies: s, presumidos, resumo };
}

// ───────────────────────── esquadrias, serralheria e vidro: a peça no tamanho dela, numa parede ─────────────────────────

const MATERIAL_DA_ESQUADRIA = Object.freeze({ 1: 'aluminio', 2: 'ferro', 3: 'madeira', 4: 'pvc', 5: 'aluminio' });

/** Parede de mostra com os vãos lado a lado (até 3), o piso na frente e o que mais a peça pedir. */
function paredeDeMostra({ largura, altura, peitoril = 0, quantos = 1, espessura = 15, material = 'parede', folga = 60, alturaDaParede }) {
  const n = Math.max(1, Math.min(3, quantos));
  const comp = Math.max(250, n * largura + (n + 1) * folga);
  const H = Math.max(alturaDaParede || 0, Math.max(260, peitoril + altura + 40));
  const passo = (comp - n * largura) / (n + 1);
  const vaos = Array.from({ length: n }, (_, k) => {
    const a1 = Math.round(passo + k * (largura + passo));
    return { a1, a2: a1 + Math.round(largura), z1: peitoril, z2: peitoril + Math.round(altura) };
  });
  const arq = { camada: 'arquitetura' };
  const pecas = [
    bloco({ ...arq, tipo: 'piso', material: 'piso' }, { x1: -40, x2: comp + 40, y1: 0, y2: espessura + 160, z1: CHAO, z2: 0 }),
    ...parede({ ...arq, tipo: 'parede', material }, { eixo: 'x', a1: 0, a2: comp, t1: 0, t2: espessura, z1: 0, z2: H, vaos }),
  ];
  return { pecas: pecas.filter(Boolean), vaos, comp, H, n };
}

/** Quadro (marco) em volta de um vão, no plano y. */
function quadro(o, { a1, a2, z1, z2, y, secao = 5 }) {
  const s = secao / 2;
  return trilha(o, [[a1 + s, y, z1 + s], [a2 - s, y, z1 + s], [a2 - s, y, z2 - s], [a1 + s, y, z2 - s], [a1 + s, y, z1 + s]], secao);
}

function receitaJanela(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura', 'modeloJanela', 'materialEsq']);
  const larg = Math.round(Math.min(400, Math.max(40, numero(completos.largura, 1.2) * 100)));
  const alt = Math.round(Math.min(250, Math.max(30, numero(completos.altura, 1.2) * 100)));
  const n = inteiroEntre(completos.quantidade, 1, 50, 1);
  const peitoril = Math.max(0, Math.min(110, 210 - alt));
  const m = MATERIAL_DA_ESQUADRIA[inteiroEntre(completos.materialEsq, 1, 5, 1)];
  const modo = inteiroEntre(completos.modeloJanela, 1, 7, 1);
  const { pecas, vaos, n: mostradas } = paredeDeMostra({ largura: larg, altura: alt, peitoril, quantos: n });
  if (n > mostradas) presumidos.push(`O desenho mostra ${mostradas} das ${n} janelas (são iguais).`);
  const arq = { camada: 'arquitetura' };
  const fr = { ...arq, tipo: 'marco', material: m };
  for (const v of vaos) {
    pecas.push(...quadro(fr, { ...v, y: 7.5, secao: 5 }));
    const z1 = v.z1 + 5;
    const z2 = v.z2 - 5;
    const vid = { ...arq, tipo: 'vidro', material: 'vidro' };
    if (modo === 1 || modo === 2) {
      const meio = (v.a1 + v.a2) / 2;
      pecas.push(bloco(vid, { x1: v.a1 + 5, x2: meio + (modo === 1 ? 4 : 0), y1: 5, y2: 6, z1, z2 }));
      pecas.push(bloco(vid, { x1: meio - (modo === 1 ? 4 : 0), x2: v.a2 - 5, y1: 9, y2: 10, z1, z2 }));
      pecas.push(barra(fr, [meio, 8, z1], [meio, 8, z2], 4));
    } else if (modo === 3 || modo === 4) {
      const linhas = modo === 3 ? Math.max(2, Math.round((z2 - z1) / 35)) : 1;
      for (let k = 0; k < linhas; k += 1) {
        const a = z1 + ((z2 - z1) * k) / linhas;
        const b = z1 + ((z2 - z1) * (k + 1)) / linhas;
        pecas.push(bloco(vid, { x1: v.a1 + 5, x2: v.a2 - 5, y1: 7, y2: 8, z1: a + 1, z2: b - 1 }));
        if (k) pecas.push(barra(fr, [v.a1 + 5, 8, a], [v.a2 - 5, 8, a], 3));
      }
    } else if (modo === 6) {
      for (let k = 0; k < 4; k += 1) {
        const a = v.a1 + 5 + ((v.a2 - v.a1 - 10) * k) / 4;
        const b = v.a1 + 5 + ((v.a2 - v.a1 - 10) * (k + 1)) / 4;
        pecas.push(bloco(vid, { x1: a + 1, x2: b - 1, y1: 7, y2: 8, z1, z2 }));
      }
    } else if (modo === 7) {
      for (let z = z1 + 6; z < z2 - 3; z += 8) pecas.push(barra({ ...fr, tipo: 'veneziana' }, [v.a1 + 5, 8, z], [v.a2 - 5, 8, z], 3));
    } else {
      pecas.push(bloco(vid, { x1: v.a1 + 5, x2: v.a2 - 5, y1: 7, y2: 8, z1, z2 }));
    }
  }
  const cena = montarCena(pecas.filter(Boolean));
  const nomes = ['de correr', 'de abrir', 'basculante', 'maxim-ar', 'pivotante', 'camarão', 'veneziana'];
  const resumo = [
    linha('medidas', 'Janela', `${metros(larg)} × ${metros(alt)}, ${nomes[modo - 1]}, de ${{ aluminio: 'alumínio', ferro: 'ferro', madeira: 'madeira', pvc: 'PVC' }[m]}${inteiroEntre(completos.materialEsq, 1, 5, 1) === 5 ? ' (vidro temperado)' : ''}`),
    linha('medidas', 'Quantas', `${n}, peitoril de ${metros(peitoril)}`),
    ...(completos.troca === true ? [linha('medidas', 'Antes', 'tirar a janela antiga')] : []),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: larg, comprimento: 15, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaPorta(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['largura', 'altura', 'modeloPorta', 'materialEsq']);
  const larg = Math.round(Math.min(400, Math.max(50, numero(completos.largura, 0.8) * 100)));
  const alt = Math.round(Math.min(300, Math.max(150, numero(completos.altura, 2.1) * 100)));
  const n = inteiroEntre(completos.quantidade, 1, 50, 1);
  const externa = completos.externa === true;
  const mId = inteiroEntre(completos.materialEsq, 1, 5, 3);
  const m = mId === 3 ? 'porta' : MATERIAL_DA_ESQUADRIA[mId];
  const modo = inteiroEntre(completos.modeloPorta, 1, 4, 1);
  const { pecas, vaos, n: mostradas } = paredeDeMostra({ largura: larg, altura: alt, quantos: n, espessura: externa ? 20 : 15 });
  if (n > mostradas) presumidos.push(`O desenho mostra ${mostradas} das ${n} portas (são iguais).`);
  const arq = { camada: 'arquitetura' };
  const fr = { ...arq, tipo: 'marco', material: mId === 3 ? 'marco' : m };
  const e = externa ? 20 : 15;
  for (const v of vaos) {
    pecas.push(...trilha(fr, [[v.a1 + 2.5, e / 2, 0], [v.a1 + 2.5, e / 2, v.z2 - 2.5], [v.a2 - 2.5, e / 2, v.z2 - 2.5], [v.a2 - 2.5, e / 2, 0]], 5));
    const folha = { ...arq, tipo: 'porta', material: mId === 5 ? 'vidro' : m };
    const z2 = v.z2 - 5;
    if (modo === 2) {
      pecas.push(bloco(folha, { x1: v.a1 + 5, x2: v.a2 - 5, y1: e + 2, y2: e + 5, z1: 1, z2 }));
      pecas.push(barra(fr, [v.a1 - 10, e + 3.5, z2 + 4], [v.a2 + (v.a2 - v.a1), e + 3.5, z2 + 4], 4));
    } else if (modo === 3) {
      for (let k = 0; k < 4; k += 1) {
        const a = v.a1 + 5 + ((v.a2 - v.a1 - 10) * k) / 4;
        const b = v.a1 + 5 + ((v.a2 - v.a1 - 10) * (k + 1)) / 4;
        pecas.push(bloco(folha, { x1: a + 0.5, x2: b - 0.5, y1: e / 2 - 2, y2: e / 2 + 2, z1: 1, z2 }));
      }
    } else {
      pecas.push(bloco(folha, { x1: v.a1 + 5, x2: v.a2 - 5, y1: e / 2 - 2, y2: e / 2 + 2, z1: 1, z2 }));
      const mx = modo === 4 ? (v.a1 + v.a2) / 2 + (v.a2 - v.a1) * 0.3 : v.a2 - 15;
      pecas.push(bloco({ ...arq, tipo: 'macaneta', material: 'inox' }, { x1: mx - 6, x2: mx + 2, y1: e / 2 + 2, y2: e / 2 + 6, z1: 100, z2: 103 }));
    }
  }
  const cena = montarCena(pecas.filter(Boolean));
  const nomes = ['de abrir', 'de correr', 'camarão', 'pivotante'];
  const resumo = [
    linha('medidas', 'Porta', `${metros(larg)} × ${metros(alt)}, ${nomes[modo - 1]}, de ${{ 1: 'alumínio', 2: 'ferro', 3: 'madeira', 4: 'PVC', 5: 'vidro temperado' }[mId]}${externa ? ', de fora' : ''}`),
    linha('medidas', 'Quantas', `${n}`),
    ...(completos.troca === true ? [linha('medidas', 'Antes', 'tirar a porta antiga')] : []),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: larg, comprimento: e, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaGrade(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura']);
  const larg = Math.round(Math.min(400, Math.max(30, numero(completos.largura, 1.2) * 100)));
  const alt = Math.round(Math.min(300, Math.max(30, numero(completos.altura, 1.2) * 100)));
  const n = inteiroEntre(completos.quantidade, 1, 50, 1);
  const peitoril = Math.max(0, Math.min(110, 210 - alt));
  const trabalhada = completos.trabalhada === true;
  const { pecas, vaos, n: mostradas } = paredeDeMostra({ largura: larg, altura: alt, peitoril, quantos: n });
  if (n > mostradas) presumidos.push(`O desenho mostra ${mostradas} das ${n} grades (são iguais).`);
  const arq = { camada: 'arquitetura' };
  const ferro = { ...arq, tipo: 'grade', material: 'ferro' };
  for (const v of vaos) {
    pecas.push(bloco({ ...arq, tipo: 'vidro', material: 'vidro' }, { x1: v.a1, x2: v.a2, y1: 7, y2: 8, z1: v.z1, z2: v.z2 }));
    const y = 19;
    pecas.push(...quadro(ferro, { a1: v.a1 - 4, a2: v.a2 + 4, z1: v.z1 - 4, z2: v.z2 + 4, y, secao: 3 }));
    for (let x = v.a1 + 11; x < v.a2 - 4; x += 11) pecas.push(barra(ferro, [x, y, v.z1 - 2], [x, y, v.z2 + 2], 1.6));
    if (trabalhada) {
      const zm = (v.z1 + v.z2) / 2;
      pecas.push(barra(ferro, [v.a1, y, zm], [v.a2, y, zm], 2.5));
      for (let x = v.a1; x + 22 <= v.a2; x += 22) {
        pecas.push(barra(ferro, [x, y + 1, zm - 11], [x + 22, y + 1, zm + 11], 1.4), barra(ferro, [x, y + 1, zm + 11], [x + 22, y + 1, zm - 11], 1.4));
      }
    }
  }
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [linha('medidas', 'Grade', `${metros(larg)} × ${metros(alt)}${trabalhada ? ', com desenho' : ''}`), linha('medidas', 'Quantas', `${n}`)];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: larg, comprimento: 20, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaPortao(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura', 'modeloPortao', 'materialPortao']);
  const larg = Math.round(Math.min(800, Math.max(80, numero(completos.largura, 3) * 100)));
  const alt = Math.round(Math.min(400, Math.max(100, numero(completos.altura, 2.2) * 100)));
  const n = inteiroEntre(completos.quantidade, 1, 10, 1);
  const modo = inteiroEntre(completos.modeloPortao, 1, 5, 1);
  const mat = inteiroEntre(completos.materialPortao, 1, 3, 1);
  const muroH = Math.max(alt + 20, 220);
  const { pecas, vaos, n: mostradas } = paredeDeMostra({ largura: larg, altura: alt, quantos: n, material: 'muro', alturaDaParede: muroH, folga: 120 });
  if (n > mostradas) presumidos.push(`O desenho mostra ${mostradas} dos ${n} portões (são iguais).`);
  const arq = { camada: 'arquitetura' };
  const aco = { ...arq, tipo: 'portao', material: mat === 3 ? 'aluminio' : 'portao' };
  for (const v of vaos) {
    const folhas = modo === 2 ? [[v.a1, (v.a1 + v.a2) / 2], [(v.a1 + v.a2) / 2, v.a2]] : [[v.a1, v.a2]];
    const y = modo === 1 ? 22 : 7.5;
    for (const [a1, a2] of folhas) {
      if (mat === 2 || modo >= 4) {
        pecas.push(bloco(aco, { x1: a1 + 2, x2: a2 - 2, y1: y - 2, y2: y + 2, z1: 2, z2: alt - 2 }));
        if (modo === 4) for (let z = 50; z < alt - 10; z += 50) pecas.push(barra(aco, [a1 + 2, y + 3, z], [a2 - 2, y + 3, z], 2));
        if (modo === 5) for (let z = 12; z < alt - 6; z += 12) pecas.push(barra(aco, [a1 + 2, y + 3, z], [a2 - 2, y + 3, z], 1.5));
      } else {
        pecas.push(...quadro(aco, { a1: a1 + 2, a2: a2 - 2, z1: 2, z2: alt - 2, y, secao: 5 }));
        if (mat === 1) for (let x = a1 + 12; x < a2 - 6; x += 10) pecas.push(barra(aco, [x, y, 4], [x, y, alt - 4], 2.5));
        else for (let z = 16; z < alt - 8; z += 14) pecas.push(bloco(aco, { x1: a1 + 6, x2: a2 - 6, y1: y - 1, y2: y + 1, z1: z, z2: z + 11 }));
      }
    }
    if (modo === 1) pecas.push(bloco({ ...arq, tipo: 'trilho', material: 'ferro' }, { x1: v.a1, x2: v.a2 + larg, y1: 20, y2: 24, z1: 0, z2: 2 }));
    if (modo === 5) pecas.push(bloco(aco, { x1: v.a1 - 5, x2: v.a2 + 5, y1: 15, y2: 45, z1: alt, z2: alt + 30 }));
    if (completos.automatico === true) pecas.push(bloco({ ...arq, tipo: 'motor', material: 'ferro' }, { x1: v.a2 + 10, x2: v.a2 + 40, y1: 25, y2: 45, z1: 0, z2: 28 }));
  }
  const cena = montarCena(pecas.filter(Boolean));
  const nomes = ['de correr', 'de abrir', 'basculante', 'seccionado', 'de enrolar'];
  const resumo = [
    linha('medidas', 'Portão', `${metros(larg)} × ${metros(alt)}, ${nomes[modo - 1]}, ${{ 1: 'grade de tubo', 2: 'chapa fechada', 3: 'alumínio' }[mat]}${completos.automatico === true ? ', com motor' : ''}`),
    linha('medidas', 'Quantos', `${n}`),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: larg, comprimento: 15, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaGuardaCorpo(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['materialGc']);
  const C = Math.round(Math.min(1500, Math.max(100, numero(completos.comprimento, 3) * 100)));
  if (numero(completos.comprimento, 3) * 100 > 1500) presumidos.push(`O desenho mostra ${metros(1500)} dos ${metros(numero(completos.comprimento, 3) * 100)} (o resto é igual).`);
  const so = completos.soCorrimao === true;
  const mId = inteiroEntre(completos.materialGc, 1, 4, 1);
  const material = { 1: 'ferro', 2: 'inox', 3: 'aluminio', 4: 'inox' }[mId];
  const arq = { camada: 'arquitetura' };
  const pecas = [];
  const m = { ...arq, tipo: so ? 'corrimao' : 'guarda-corpo', material };
  if (so) {
    // uma escada encostada na parede, com o corrimão nela
    const H = 280;
    pecas.push(bloco({ ...arq, tipo: 'piso', material: 'piso' }, { x1: -60, x2: C + 160, y1: 0, y2: 180, z1: CHAO, z2: 0 }));
    pecas.push(...parede({ ...arq, tipo: 'parede', material: 'parede' }, { eixo: 'x', a1: -60, a2: C + 160, t1: 0, t2: 15, z1: 0, z2: H + 200 }));
    pecas.push(...escada(arq, { x1: 0, x2: C, y1: 15, y2: 115, z: 0, altura: H, eixo: 'x' }));
    pecas.push(bloco({ ...arq, tipo: 'piso', material: 'piso' }, { x1: C, x2: C + 160, y1: 15, y2: 115, z1: 0, z2: H }));
    pecas.push(barra(m, [0, 22, 90], [C, 22, H + 90], 4.5));
    for (let x = 30; x < C; x += 100) pecas.push(barra(m, [x, 15, 90 + (H * x) / C - 6], [x, 22, 90 + (H * x) / C - 2], 2));
  } else {
    // a sacada: a laje no alto, com o guarda-corpo na frente e nos lados
    const zl = 300;
    pecas.push(...parede({ ...arq, tipo: 'parede', material: 'parede' }, { eixo: 'x', a1: -60, a2: C + 60, t1: 0, t2: 15, z1: 0, z2: zl + 280, vaos: [{ a1: Math.round(C / 2) - 80, a2: Math.round(C / 2) + 80, z1: zl + 15, z2: zl + 230 }] }));
    pecas.push(bloco({ ...arq, tipo: 'laje', material: 'laje' }, { x1: 0, x2: C, y1: 15, y2: 165, z1: zl, z2: zl + 15 }));
    pecas.push(bloco({ ...arq, tipo: 'piso', material: 'piso' }, { x1: -60, x2: C + 60, y1: 0, y2: 240, z1: CHAO, z2: 0 }));
    const z0 = zl + 15;
    const caminho = [[5, 15], [5, 160], [C - 5, 160], [C - 5, 15]];
    for (let k = 0; k + 1 < caminho.length; k += 1) {
      const [a, b] = [caminho[k], caminho[k + 1]];
      pecas.push(barra(m, [a[0], a[1], z0 + 110], [b[0], b[1], z0 + 110], 5));
      const comp = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (mId === 4) {
        const n = Math.max(1, Math.ceil(comp / 120));
        for (let j = 0; j < n; j += 1) {
          const f1 = j / n;
          const f2 = (j + 1) / n;
          const p1 = [a[0] + (b[0] - a[0]) * f1, a[1] + (b[1] - a[1]) * f1];
          const p2 = [a[0] + (b[0] - a[0]) * f2, a[1] + (b[1] - a[1]) * f2];
          const c = { x1: Math.min(p1[0], p2[0]) - 1, x2: Math.max(p1[0], p2[0]) + 1, y1: Math.min(p1[1], p2[1]) - 1, y2: Math.max(p1[1], p2[1]) + 1 };
          pecas.push(bloco({ ...arq, tipo: 'vidro', material: 'vidro' }, { ...c, z1: z0 + 5, z2: z0 + 105 }));
          pecas.push(barra(m, [p1[0], p1[1], z0], [p1[0], p1[1], z0 + 108], 4));
        }
      } else if (mId === 2) {
        const n = Math.max(1, Math.ceil(comp / 120));
        for (let j = 0; j <= n; j += 1) pecas.push(barra(m, [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, z0], [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, z0 + 108], 4));
        for (const z of [z0 + 30, z0 + 60, z0 + 85]) pecas.push(barra(m, [a[0], a[1], z], [b[0], b[1], z], 2));
      } else {
        const n = Math.max(1, Math.ceil(comp / 11));
        for (let j = 0; j <= n; j += 1) pecas.push(barra(m, [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, z0], [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, z0 + 108], 1.8));
      }
    }
  }
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', so ? 'Corrimão' : 'Guarda-corpo', `${metros(numero(completos.comprimento, 3) * 100)}, de ${{ 1: 'ferro', 2: 'inox', 3: 'alumínio', 4: 'vidro (com coluna de inox)' }[mId]}`),
    ...(so ? [] : [linha('medidas', 'Altura', metros(110))]),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: C, comprimento: 165, peDireito: 110, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaEscadaMetalica(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['quantidade', 'corrimao']);
  const H = Math.round(Math.min(600, Math.max(100, numero(completos.altura, 2.9) * 100)));
  const n = inteiroEntre(completos.quantidade, 1, 10, 1);
  const caracol = completos.caracol === true;
  const corrimao = completos.corrimao !== false;
  const arq = { camada: 'arquitetura' };
  const aco = { ...arq, material: 'aco' };
  const degraus = Math.max(4, Math.ceil(H / 18.5));
  const pecas = [];
  let largura;
  let fundo;
  if (caracol) {
    const r = 80;
    largura = 2 * r;
    fundo = 2 * r;
    const cx = r;
    const cy = r;
    pecas.push(cilindro({ ...aco, tipo: 'coluna' }, { x: cx, y: cy, raio: 6, z1: 0, z2: H + 100, lados: 10 }));
    const passo = (2 * Math.PI) / 13;
    const borda = [];
    for (let k = 0; k < degraus; k += 1) {
      const a1 = k * passo;
      const a2 = a1 + passo * 1.05;
      const z = (H * (k + 1)) / degraus;
      const base = [[cx, cy], [cx + r * Math.cos(a1), cy + r * Math.sin(a1)], [cx + r * Math.cos(a2), cy + r * Math.sin(a2)]];
      pecas.push(prisma({ ...arq, tipo: 'degrau', material: 'chapa-xadrez' }, base, z - 4, z));
      borda.push([cx + (r - 3) * Math.cos(a1 + passo / 2), cy + (r - 3) * Math.sin(a1 + passo / 2), z]);
    }
    if (corrimao) {
      pecas.push(...trilha({ ...aco, tipo: 'corrimao' }, borda.map(([x, y, z]) => [x, y, z + 90]), 4));
      for (const [x, y, z] of borda.filter((_, i) => i % 2 === 0)) pecas.push(barra({ ...aco, tipo: 'corrimao' }, [x, y, z], [x, y, z + 90], 2.5));
    }
  } else {
    largura = 90;
    fundo = Math.round(degraus * 27);
    pecas.push(...escada({ ...arq, material: 'chapa-xadrez' }, { x1: 0, x2: largura, y1: 0, y2: fundo, z: 0, altura: H, degraus, eixo: 'y', sobeParaMais: false }).map((p) => ({ ...p, caixa: { ...p.caixa } })));
    for (const x of [-4, largura + 4]) pecas.push(barra({ ...aco, tipo: 'banzo' }, [x, fundo, 0], [x, 0, H], 8));
    if (corrimao) {
      for (const x of [-4, largura + 4]) {
        pecas.push(barra({ ...aco, tipo: 'corrimao' }, [x, fundo, 90], [x, 0, H + 90], 4));
        for (let k = 0; k <= 3; k += 1) {
          const y = fundo - (fundo * k) / 3;
          const z = (H * k) / 3;
          pecas.push(barra({ ...aco, tipo: 'corrimao' }, [x, y, z], [x, y, z + 90], 3));
        }
      }
    }
  }
  // o piso de baixo e o de cima (onde a escada chega)
  pecas.push(bloco({ ...arq, tipo: 'piso', material: 'piso' }, { x1: -100, x2: largura + 100, y1: -150, y2: fundo + 120, z1: CHAO, z2: 0 }));
  pecas.push(bloco({ ...arq, tipo: 'laje', material: 'laje' }, { x1: -100, x2: largura + 100, y1: -150, y2: caracol ? 0 : 0, z1: H - 12, z2: H }));
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Escada', `${caracol ? 'caracol' : 'reta'}, vence ${metros(H)}, ${degraus} degraus${corrimao ? ', com corrimão' : ''}`),
    linha('medidas', 'Quantas', `${n}`),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura, comprimento: fundo, peDireito: H, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaBox(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura', 'modeloBox', 'profundidade']);
  const larg = Math.round(Math.min(300, Math.max(60, numero(completos.largura, 1.2) * 100)));
  const alt = Math.round(Math.min(260, Math.max(150, numero(completos.altura, 1.9) * 100)));
  const prof = Math.round(Math.min(200, Math.max(60, numero(completos.profundidade, 0.9) * 100)));
  const modo = inteiroEntre(completos.modeloBox, 1, 3, 1);
  const n = inteiroEntre(completos.quantidade, 1, 10, 1);
  const arq = { camada: 'arquitetura' };
  const W = larg + 15 + 100;
  const L = prof + 15 + 120;
  const pecas = comodoAberto(arq, { W, L, pe: 250, materiais: { fundo: 'azulejo', esquerda: 'azulejo', frente: 'azulejo', direita: 'azulejo' } });
  const x1 = 15;
  const x2 = 15 + larg;
  const y = 15 + prof;
  const vid = { ...arq, tipo: 'box', material: 'vidro' };
  const perfil = { ...arq, tipo: 'perfil', material: 'aluminio' };
  if (modo === 1) {
    const meio = (x1 + x2) / 2;
    pecas.push(bloco(vid, { x1, x2: meio + 5, y1: y - 3, y2: y - 2, z1: 2, z2: alt }), bloco(vid, { x1: meio - 5, x2, y1: y + 1, y2: y + 2, z1: 2, z2: alt }));
    pecas.push(barra(perfil, [x1, y, alt + 2], [x2, y, alt + 2], 4));
  } else if (modo === 2) {
    pecas.push(bloco(vid, { x1, x2: x1 + larg * 0.45, y1: y - 1, y2: y, z1: 2, z2: alt }), bloco(vid, { x1: x1 + larg * 0.45 + 2, x2, y1: y + 3, y2: y + 4, z1: 2, z2: alt }));
  } else {
    pecas.push(bloco(vid, { x1, x2, y1: y - 1, y2: y, z1: 2, z2: alt }), bloco(vid, { x1: x2, x2: x2 + 1, y1: 15, y2: y, z1: 2, z2: alt }));
    pecas.push(barra(perfil, [x1, y, alt + 2], [x2, y, alt + 2], 4), barra(perfil, [x2, y, alt + 2], [x2, 15, alt + 2], 4));
  }
  if (modo !== 3) pecas.push(...parede({ ...arq, tipo: 'parede', material: 'azulejo' }, { eixo: 'y', a1: 15, a2: y + 4, t1: x2, t2: x2 + 10, z1: 0, z2: 250 }));
  pecas.push(bloco({ ...arq, tipo: 'soleira', material: 'granito' }, { x1, x2, y1: y - 4, y2: y + 4, z1: 0, z2: 2 }));
  pecas.push(bloco({ ...arq, tipo: 'chuveiro', material: 'inox' }, { x1: (x1 + x2) / 2 - 8, x2: (x1 + x2) / 2 + 8, y1: 15, y2: 45, z1: 205, z2: 210 }));
  const cena = montarCena(pecas.filter(Boolean));
  if (n > 1) presumidos.push(`O desenho mostra 1 dos ${n} boxes (são iguais).`);
  const resumo = [
    linha('medidas', 'Box', `${metros(larg)}${modo === 3 ? ` + ${metros(prof)} (de canto)` : ''}, vidro de ${metros(alt)}, ${{ 1: 'de correr', 2: 'de abrir', 3: 'de canto' }[modo]}`),
    linha('medidas', 'Quantos', `${n}`),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: larg, comprimento: prof, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaSacada(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const v = variaveis(completos, modelo);
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura']);
  const C = Math.round(Math.min(1500, Math.max(100, numero(completos.comprimento, 4) * 100)));
  const alt = Math.round(Math.min(300, Math.max(100, numero(completos.altura, 2.3) * 100)));
  const folhas = Math.max(2, Math.round(numero(v.folhas, Math.ceil(C / 60))));
  const arq = { camada: 'arquitetura' };
  const fundo = 150;
  const pecas = [
    bloco({ ...arq, tipo: 'piso', material: 'piso' }, { x1: 0, x2: C, y1: 0, y2: fundo, z1: CHAO, z2: 0 }),
    ...parede({ ...arq, tipo: 'parede', material: 'parede' }, { eixo: 'x', a1: -15, a2: C + 15, t1: -15, t2: 0, z1: 0, z2: alt + 20, vaos: [{ a1: Math.round(C / 2) - 90, a2: Math.round(C / 2) + 90, z1: 0, z2: 220 }] }),
    ...parede({ ...arq, tipo: 'parede', material: 'parede' }, { eixo: 'y', a1: 0, a2: fundo, t1: -15, t2: 0, z1: 0, z2: alt + 20 }),
    ...parede({ ...arq, tipo: 'parede', material: 'parede' }, { eixo: 'y', a1: 0, a2: fundo, t1: C, t2: C + 15, z1: 0, z2: alt + 20 }),
    bloco({ camada: 'cobertura', tipo: 'laje', material: 'laje' }, { x1: -15, x2: C + 15, y1: -15, y2: fundo, z1: alt + 20, z2: alt + 32 }),
  ];
  const vid = { ...arq, tipo: 'vidro', material: 'vidro' };
  const perfil = { ...arq, tipo: 'perfil', material: 'aluminio' };
  for (let k = 0; k < folhas; k += 1) {
    const a = (C * k) / folhas;
    const b = (C * (k + 1)) / folhas;
    const y = fundo - 6 - (k % 2) * 3;
    pecas.push(bloco(vid, { x1: a + 0.5, x2: b - 0.5, y1: y, y2: y + 1, z1: 3, z2: alt + 17 }));
  }
  pecas.push(barra(perfil, [0, fundo - 5, 2], [C, fundo - 5, 2], 4), barra(perfil, [0, fundo - 5, alt + 18], [C, fundo - 5, alt + 18], 4));
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Envidraçamento', `${metros(C)} de frente, ${metros(alt)} de altura, ${folhas} folhas`),
    linha('medidas', 'Vidro', completos.vidroLaminado === true ? 'laminado' : 'temperado'),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: C, comprimento: fundo, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: 'teto', presumidos, resumo };
}

function receitaEspelho(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['altura']);
  const larg = Math.round(Math.min(400, Math.max(20, numero(completos.largura, 1.5) * 100)));
  const alt = Math.round(Math.min(250, Math.max(20, numero(completos.altura, 0.8) * 100)));
  const n = inteiroEntre(completos.quantidade, 1, 20, 1);
  const z1 = alt > 150 ? 20 : 100;
  const { pecas, vaos, n: mostradas } = paredeDeMostra({ largura: larg, altura: alt, peitoril: z1, quantos: n });
  // sem vão: o espelho vai na face da parede
  const arq = { camada: 'arquitetura' };
  const limpa = pecas.filter((p) => p.tipo !== 'parede');
  const comp = Math.max(...pecas.filter((p) => p.tipo === 'parede').map((p) => p.caixa.x2));
  const H = Math.max(...pecas.filter((p) => p.tipo === 'parede').map((p) => p.caixa.z2));
  limpa.push(...parede({ ...arq, tipo: 'parede', material: 'azulejo' }, { eixo: 'x', a1: 0, a2: comp, t1: 0, t2: 15, z1: 0, z2: H }));
  for (const v of vaos) {
    limpa.push(bloco({ ...arq, tipo: 'espelho', material: 'espelho' }, { x1: v.a1, x2: v.a2, y1: 15, y2: 16.5, z1: v.z1, z2: v.z2 }));
    if (completos.bisote === true) limpa.push(...quadro({ ...arq, tipo: 'bisote', material: 'espelho-borda' }, { a1: v.a1, a2: v.a2, z1: v.z1, z2: v.z2, y: 17, secao: 2 }));
    if (z1 >= 100) limpa.push(...bancadaComCuba(arq, { x1: v.a1, x2: v.a2, y0: 15, fundo: 50, comArmario: false }));
  }
  if (n > mostradas) presumidos.push(`O desenho mostra ${mostradas} dos ${n} espelhos (são iguais).`);
  const cena = montarCena(limpa.filter(Boolean));
  const resumo = [linha('medidas', 'Espelho', `${metros(larg)} × ${metros(alt)}${completos.bisote === true ? ', com bisotê' : ''}`), linha('medidas', 'Quantos', `${n}`)];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: larg, comprimento: 2, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

function receitaVidroSobMedida(tipo, completos, ctx) {
  const { modelo, presumido } = ctx;
  const presumidos = presumidosDoModelo(modelo, completos, presumido, ['peca', 'tipoVidro', 'espessura']);
  const larg = Math.round(Math.min(600, Math.max(20, numero(completos.largura, 1) * 100)));
  const alt = Math.round(Math.min(400, Math.max(20, numero(completos.altura, 1) * 100)));
  const n = inteiroEntre(completos.quantidade, 1, 50, 1);
  const pc = inteiroEntre(completos.peca, 1, 5, 1);
  const mostradas = Math.min(3, n);
  if (n > mostradas) presumidos.push(`O desenho mostra ${mostradas} das ${n} peças (são iguais).`);
  const arq = { camada: 'arquitetura' };
  const vid = { ...arq, tipo: 'vidro', material: 'vidro' };
  const perfil = { ...arq, tipo: 'perfil', material: 'aluminio' };
  const total = mostradas * larg + (mostradas - 1) * 40;
  const pecas = [bloco({ ...arq, tipo: 'piso', material: 'piso' }, { x1: -80, x2: total + 80, y1: -80, y2: 260, z1: CHAO, z2: 0 })];
  pecas.push(...parede({ ...arq, tipo: 'parede', material: 'parede' }, { eixo: 'x', a1: -80, a2: total + 80, t1: -95, t2: -80, z1: 0, z2: Math.max(280, alt + 40) }));
  for (let k = 0; k < mostradas; k += 1) {
    const x1 = k * (larg + 40);
    const x2 = x1 + larg;
    if (pc === 1) {
      pecas.push(bloco(vid, { x1, x2, y1: 100, y2: 101, z1: 2, z2: alt }));
      pecas.push(barra(perfil, [x1, 100.5, 1], [x2, 100.5, 1], 3), barra(perfil, [x1, 100.5, alt + 1], [x2, 100.5, alt + 1], 3));
    } else if (pc === 2) {
      pecas.push(bloco({ ...arq, tipo: 'balcao', material: 'madeira' }, { x1, x2, y1: 40, y2: 100, z1: 0, z2: 90 }));
      pecas.push(bloco(vid, { x1, x2, y1: 99, y2: 100, z1: 90, z2: 90 + Math.min(alt, 80) }), bloco(vid, { x1, x2, y1: 40, y2: 100, z1: 90 + Math.min(alt, 80), z2: 91 + Math.min(alt, 80) }));
    } else if (pc === 3) {
      const fundo = Math.min(alt, 200);
      for (const [x, y] of [[x1 + 5, 40], [x2 - 10, 40], [x1 + 5, 40 + fundo - 5], [x2 - 10, 40 + fundo - 5]]) pecas.push(bloco({ ...arq, tipo: 'pe', material: 'aco' }, { x1: x, x2: x + 5, y1: y - 5, y2: y, z1: 0, z2: 74 }));
      pecas.push(bloco(vid, { x1, x2, y1: 35, y2: 35 + fundo, z1: 74, z2: 75 }));
    } else if (pc === 4) {
      const fundo = Math.min(alt, 250);
      pecas.push(bloco(vid, { x1, x2, y1: -80, y2: -80 + fundo, z1: 260, z2: 261 }));
      for (const x of [x1 + 10, x2 - 10]) pecas.push(barra({ ...arq, tipo: 'mao-francesa', material: 'inox' }, [x, -80, 200], [x, -80 + fundo * 0.8, 260], 3));
    } else {
      pecas.push(bloco(vid, { x1, x2, y1: 100, y2: 101, z1: 0, z2: alt }));
      const colunas = Math.max(1, Math.round(larg / 125));
      for (let j = 0; j <= colunas; j += 1) {
        const x = x1 + (larg * j) / colunas;
        pecas.push(barra(perfil, [x, 102, 0], [x, 102, alt], 5));
      }
      for (const z of [0, alt]) pecas.push(barra(perfil, [x1, 102, z], [x2, 102, z], 5));
    }
  }
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Vidro', `${metros(larg)} × ${metros(alt)}, ${{ 1: 'divisória ou vidro fixo', 2: 'vitrine', 3: 'tampo ou prateleira', 4: 'cobertura', 5: 'fachada' }[pc]}`),
    linha('medidas', 'Tipo', `${{ 1: 'comum', 2: 'temperado', 3: 'laminado' }[inteiroEntre(completos.tipoVidro, 1, 3, 2)]}, ${inteiroEntre(completos.espessura, 3, 25, 8)} mm`),
    linha('medidas', 'Quantas', `${n}`),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: larg, comprimento: alt, peDireito: alt, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: null, presumidos, resumo };
}

// ───────────────────────── eletricista e encanador: a casa com a instalação desenhada em linhas ─────────────────────────

/**
 * O serviço avulso de cada tipo: a rede (elétrica, água fria, água quente, esgoto, gás), o que vai em cada ponto e de
 * onde sai a quantidade (o campo do modelo).
 */
const INSTALACOES = Object.freeze({
  'eletricista-ar': { rede: 'eletrica', item: 'ar', campo: 'quantidade', nome: 'ar-condicionado' },
  'eletricista-aterramento': { rede: 'eletrica', item: 'haste', campo: 'quantidade', nome: 'aterramento' },
  'eletricista-carro': { rede: 'eletrica', item: 'carregador', campo: 'quantidade', nome: 'carregador de carro' },
  'eletricista-chuveiro': { rede: 'eletrica', item: 'chuveiro', campo: 'quantidade', nome: 'chuveiro elétrico' },
  'eletricista-entrada': { rede: 'eletrica', item: 'entrada', campo: 'quantidade', nome: 'padrão de entrada' },
  'eletricista-fiacao': { rede: 'eletrica', item: 'tomada', area: true, nome: 'fiação' },
  'eletricista-fita-led': { rede: 'eletrica', item: 'fita', comprimento: true, nome: 'fita de LED' },
  'eletricista-infra': { rede: 'eletrica', item: 'tomada', campo: 'pontos', nome: 'eletrodutos e caixinhas' },
  'eletricista-instalacao': { rede: 'eletrica', item: 'tomada', area: true, quadro: true, nome: 'instalação elétrica' },
  'eletricista-pontos': { rede: 'eletrica', item: 'tomada', campo: 'pontos', nome: 'pontos de tomada e luz' },
  'eletricista-quadro': { rede: 'eletrica', item: 'circuito', campo: 'circuitos', quadro: true, nome: 'quadro de energia' },
  'eletricista-spots': { rede: 'eletrica', item: 'spot', campo: 'quantidade', forro: true, nome: 'spots' },
  'eletricista-ventilador': { rede: 'eletrica', item: 'ventilador', campo: 'quantidade', forro: true, nome: 'ventilador de teto' },
  'encanador-aquecedor': { rede: 'quente', item: 'aquecedor', campo: 'quantidade', nome: 'aquecedor' },
  'encanador-bomba': { rede: 'fria', item: 'bomba', campo: 'quantidade', nome: 'bomba d\'água' },
  'encanador-caixa-dagua': { rede: 'fria', item: 'caixa', campo: 'quantidade', nome: 'caixa d\'água' },
  'encanador-caixa-gordura': { rede: 'esgoto', item: 'gordura', campo: 'quantidade', nome: 'caixa de gordura' },
  'encanador-esgoto': { rede: 'esgoto', item: 'esgoto', comprimento: true, nome: 'rede de esgoto' },
  'encanador-gas': { rede: 'gas', item: 'gas', campo: 'pontos', nome: 'gás' },
  'encanador-pia': { rede: 'fria', item: 'pia', campo: 'quantidade', nome: 'pia' },
  'encanador-pontos': { rede: 'fria', item: 'ponto', campo: 'pontos', nome: 'pontos de água' },
  'encanador-solar': { rede: 'quente', item: 'solar', campo: 'quantidade', nome: 'aquecedor solar' },
  'encanador-tanque': { rede: 'fria', item: 'tanque', campo: 'quantidade', nome: 'tanque' },
  'encanador-torneira': { rede: 'fria', item: 'torneira', campo: 'quantidade', nome: 'torneira' },
  'encanador-tubulacao': { rede: 'fria', item: 'ponto', comprimento: true, nome: 'tubulação de água' },
  'encanador-vaso': { rede: 'fria', item: 'vaso', campo: 'quantidade', nome: 'vaso sanitário' },
  'encanador-vazamento': { rede: 'fria', item: 'vazamento', campo: 'quantidade', nome: 'conserto de vazamento' },
});

const MATERIAL_DA_REDE = Object.freeze({ eletrica: 'eletroduto', fria: 'agua-fria', quente: 'agua-quente', esgoto: 'esgoto', gas: 'gas' });
const NOME_DA_REDE = Object.freeze({ eletrica: 'eletroduto', fria: 'cano de água fria', quente: 'cano de água quente', esgoto: 'cano de esgoto', gas: 'cano de gás' });

function receitaInstalacao(tipo, completos, ctx) {
  const { modelo } = ctx;
  const def = INSTALACOES[tipo];
  const presumidos = [];
  const areaDaCasa = def.area ? Math.max(20, Math.min(400, numero(completos.area, 60))) : 60;
  if (!def.area) presumidos.push('Casa de 60 m² só para mostrar onde a instalação passa; a obra é o serviço.');
  const { W, L } = ladosPelaArea(Math.min(areaDaCasa, 120), 1.3, 400);
  if (def.area && areaDaCasa > 120) presumidos.push(`O desenho mostra uma casa de 120 m² (a obra é de ${textoDoNumero(areaDaCasa, 0)} m²).`);
  const pe = 280;
  const esgoto = def.rede === 'esgoto' || ['pia', 'vaso', 'tanque'].includes(def.item);
  const arq = { camada: 'arquitetura' };
  const pecas = comodoAberto(arq, { W, L, pe, ...(esgoto ? { opacidadeDoPiso: 0.55 } : {}) });
  const mat = MATERIAL_DA_REDE[def.rede];
  const ins = { camada: 'instalacoes' };
  const secao = def.rede === 'eletrica' ? 6 : 7;
  let quantos;
  if (def.area) quantos = Math.min(16, Math.max(4, Math.ceil(areaDaCasa / 6)));
  else if (def.comprimento) quantos = 0;
  else quantos = inteiroEntre(completos[def.campo], 1, 99, 1);
  const mostrados = Math.min(12, quantos);
  if (quantos > mostrados) presumidos.push(`O desenho mostra ${mostrados} dos ${quantos} pontos.`);
  const zt = pe - 15;
  const yF = 19;
  const xE = 19;
  // a origem: o quadro (elétrica), a caixa d'água (água), o aquecedor (quente), o abrigo do gás
  let origem;
  const caixaDagua = () => {
    const n = def.item === 'caixa' ? Math.min(3, mostrados) : 1;
    pecas.push(bloco({ ...arq, tipo: 'laje', material: 'laje' }, { x1: 0, x2: Math.max(200, 10 + n * 115), y1: 0, y2: 200, z1: pe, z2: pe + 10 }));
    for (let k = 0; k < n; k += 1) pecas.push(cilindro({ ...ins, tipo: 'caixa-dagua', material: 'caixa-dagua' }, { x: 60 + k * 115, y: 60, raio: 50, z1: pe + 10, z2: pe + 110, lados: 14 }));
    pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: 'agua-fria' }, [[60, 60, pe + 12], [60, 60, zt + 4], [xE, yF + 41, zt], [xE, yF, zt]], 7));
    return [xE, yF, zt];
  };
  if (def.rede === 'eletrica') {
    const q = def.quadro || def.item === 'circuito';
    const c = { x1: 15, x2: 25, y1: L - 160, y2: L - 100, z1: 120, z2: q ? 200 : 170 };
    pecas.push(bloco({ ...ins, tipo: 'quadro', material: 'quadro' }, c));
    pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[xE + 4, L - 130, c.z2], [xE + 4, L - 130, zt], [xE, yF, zt]], secao));
    origem = [xE, yF, zt];
  } else if (def.rede === 'gas') {
    pecas.push(bloco({ ...ins, tipo: 'abrigo', material: 'concreto-claro' }, { x1: -90, x2: -10, y1: L - 160, y2: L - 60, z1: CHAO, z2: 120 }));
    pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[-10, L - 110, 40], [xE, L - 110, 40], [xE, yF, 40]], secao));
    origem = [xE, yF, 40];
  } else if (def.rede === 'esgoto') {
    origem = null;
  } else {
    origem = caixaDagua();
  }
  const pontos = pontosNasParedes(Math.max(1, mostrados), { W, L });
  const tronco = (zOrigem = zt) => {
    const ate = Math.max(...pontos.filter((p) => p.parede === 'fundo').map((p) => p.a), 60);
    const ateY = Math.max(...pontos.filter((p) => p.parede === 'esquerda').map((p) => p.a), 60);
    pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[ate, yF, zOrigem], [xE, yF, zOrigem], [xE, ateY, zOrigem]], secao));
  };
  const naParede = (p, z) => (p.parede === 'fundo' ? [p.a, yF, z] : [xE, p.a, z]);
  const caixaNaParede = (p, { largura, altura, z1, fundo = 8, material, tipo: t = 'ponto' }) => {
    const c = p.parede === 'fundo'
      ? { x1: p.a - largura / 2, x2: p.a + largura / 2, y1: 15, y2: 15 + fundo }
      : { x1: 15, x2: 15 + fundo, y1: p.a - largura / 2, y2: p.a + largura / 2 };
    pecas.push(bloco({ ...ins, tipo: t, material }, { ...c, z1, z2: z1 + altura }));
  };
  const desce = (p, z) => pecas.push(barra({ ...ins, tipo: 'linha', contorno: false, material: mat }, naParede(p, origem ? origem[2] : zt), naParede(p, z), secao));
  const itens = [];
  if (def.comprimento) {
    // uma linha do comprimento pedido (até o que cabe nas paredes)
    const C = Math.round(Math.max(100, numero(completos.comprimento, 10) * 100));
    if (def.item === 'fita') {
      const caminho = [[L - 40, 'y'], [15 + 3, 'canto'], [W - 40, 'x']];
      const total = (L - 55) + (W - 55);
      const cabe = Math.min(C, total);
      const ate = Math.min(L - 40, 18 + cabe);
      pecas.push(...trilha({ ...ins, tipo: 'fita', material: 'fita-led', contorno: false }, [[18, ate, pe - 4], [18, 18, pe - 4], ...(cabe > L - 55 ? [[Math.min(W - 40, 18 + cabe - (L - 55)), 18, pe - 4]] : [])], 6));
      pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[xE, yF, zt], [xE, yF, pe - 6]], secao));
      if (C > total) presumidos.push(`O desenho mostra ${metros(total)} dos ${metros(C)} de fita.`);
      void caminho;
      itens.push(`${metros(C)} de fita no alto da parede`);
    } else if (def.item === 'esgoto') {
      const comp = Math.min(C, 2500);
      if (C > comp) presumidos.push(`O desenho mostra ${metros(comp)} dos ${metros(C)} de rede.`);
      pecas.push(...vaso(arq, 60, 15));
      const z = -25;
      const pontosDaRede = [[60, 50, 0], [60, 50, z], [60, L + 60, z - 4], [60, L + 60 + comp - 60, z - 4 - comp * 0.02]];
      pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: 'esgoto' }, pontosDaRede, 10));
      for (let y = L + 60; y <= L + comp; y += 1000) pecas.push(bloco({ ...arq, tipo: 'caixa', material: 'concreto-claro' }, { x1: 30, x2: 90, y1: y - 30, y2: y + 30, z1: CHAO, z2: CHAO + 4 }));
      pecas.push(bloco({ camada: 'terreno', tipo: 'terreno', material: 'terreno', contorno: false, opacidade: 0.5 }, { x1: -150, x2: W + 150, y1: L, y2: L + comp + 100, z1: CHAO - 30, z2: CHAO }, ['+z', '+y', '-x', '+x']));
      itens.push(`${metros(C)} de cano de esgoto, com caixa de inspeção a cada ${metros(1000)}`);
    } else {
      const comp = Math.min(C, (W - 80) + (L - 80));
      tronco();
      const f = Math.min(comp, W - 80);
      pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[xE, yF, zt], [xE + f, yF, zt]], secao));
      if (comp > f) pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[xE, yF, zt], [xE, yF + comp - f, zt]], secao));
      for (const p of pontos.slice(0, 4)) { desce(p, 60); caixaNaParede(p, { largura: 10, altura: 10, z1: 55, material: mat }); }
      itens.push(`${metros(C)} de ${NOME_DA_REDE[def.rede]}`);
    }
  } else {
    if (def.rede !== 'esgoto' && def.item !== 'entrada' && def.item !== 'haste' && def.item !== 'solar' && def.item !== 'bomba' && def.item !== 'aquecedor') tronco(origem ? origem[2] : zt);
    for (let k = 0; k < mostrados; k += 1) {
      const p = pontos[k];
      switch (def.item) {
        case 'tomada':
        case 'circuito': {
          const z = k % 3 === 2 ? 110 : 30;
          desce(p, z);
          caixaNaParede(p, { largura: 10, altura: 10, z1: z - 5, material: 'tomada' });
          break;
        }
        case 'ar':
          desce(p, 230);
          caixaNaParede(p, { largura: 85, altura: 30, z1: 225, fundo: 22, material: 'aparelho', tipo: 'ar-condicionado' });
          break;
        case 'chuveiro':
          desce(p, 205);
          caixaNaParede(p, { largura: 14, altura: 6, z1: 202, fundo: 30, material: 'inox', tipo: 'chuveiro' });
          break;
        case 'carregador':
          desce(p, 125);
          caixaNaParede(p, { largura: 30, altura: 45, z1: 110, fundo: 12, material: 'aparelho', tipo: 'carregador' });
          break;
        case 'spot':
        case 'ventilador': {
          const cx = Math.round(80 + ((W - 160) * ((k % 3) + 0.5)) / 3);
          const cy = Math.round(80 + ((L - 160) * (Math.floor(k / 3) + 0.5)) / Math.ceil(mostrados / 3));
          pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[xE, yF, pe + 8], [cx, yF, pe + 8], [cx, cy, pe + 8]], secao));
          if (def.item === 'spot') pecas.push(cilindro({ ...ins, tipo: 'spot', material: 'inox' }, { x: cx, y: cy, raio: 6, z1: pe - 3, z2: pe, lados: 10 }));
          else {
            pecas.push(barra({ ...ins, tipo: 'ventilador', material: 'aparelho' }, [cx, cy, pe], [cx, cy, pe - 45], 3));
            for (let j = 0; j < 4; j += 1) {
              const a = (j * Math.PI) / 2 + 0.3;
              pecas.push(barra({ ...ins, tipo: 'ventilador', material: 'madeira' }, [cx, cy, pe - 45], [cx + 55 * Math.cos(a), cy + 55 * Math.sin(a), pe - 47], 4));
            }
          }
          break;
        }
        case 'aquecedor':
        case 'solar':
          break;
        case 'pia':
          desce(p, 60);
          if (p.parede === 'fundo') pecas.push(...bancadaComCuba(arq, { x1: p.a - 60, x2: p.a + 60, y0: 15, fundo: 55 }));
          else caixaNaParede(p, { largura: 120, altura: 90, z1: 0, fundo: 55, material: 'armario', tipo: 'pia' });
          pecas.push(barra({ ...ins, tipo: 'linha', contorno: false, material: 'esgoto' }, naParede(p, 40), [...naParede(p, -25).slice(0, 2), -25], 8));
          break;
        case 'tanque':
          desce(p, 100);
          caixaNaParede(p, { largura: 60, altura: 85, z1: 0, fundo: 55, material: 'louca', tipo: 'tanque' });
          pecas.push(barra({ ...ins, tipo: 'linha', contorno: false, material: 'esgoto' }, naParede(p, 30), naParede(p, -25), 8));
          break;
        case 'vaso':
          desce(p, 25);
          if (p.parede === 'fundo') pecas.push(...vaso(arq, p.a, 15));
          else caixaNaParede(p, { largura: 40, altura: 80, z1: 0, fundo: 65, material: 'louca', tipo: 'vaso' });
          pecas.push(barra({ ...ins, tipo: 'linha', contorno: false, material: 'esgoto' }, [...naParede(p, 0).slice(0, 2).map((v, i) => v + (i === (p.parede === 'fundo' ? 1 : 0) ? 30 : 0)), 0], [...naParede(p, 0).slice(0, 2).map((v, i) => v + (i === (p.parede === 'fundo' ? 1 : 0) ? 30 : 0)), -25], 10));
          break;
        case 'torneira':
          desce(p, 100);
          caixaNaParede(p, { largura: 6, altura: 6, z1: 97, fundo: 15, material: 'inox', tipo: 'torneira' });
          break;
        case 'gas':
          caixaNaParede(p, { largura: 10, altura: 10, z1: 35, material: 'gas' });
          break;
        case 'gordura':
        case 'bomba':
        case 'caixa':
        case 'entrada':
        case 'haste':
          break;
        default: {
          // pontos de água (os quentes em vermelho) e o conserto de vazamento
          const quente = def.item === 'ponto' && k < inteiroEntre(completos.quentes, 0, 99, 0);
          desce(p, 60);
          caixaNaParede(p, { largura: 10, altura: 10, z1: 55, material: quente ? 'agua-quente' : mat });
          if (quente) pecas.push(barra({ ...ins, tipo: 'linha', contorno: false, material: 'agua-quente' }, naParede(p, zt - 8), naParede(p, 70), secao));
          if (def.item === 'vazamento') {
            const [x, y] = naParede(p, 0);
            pecas.push(barra({ ...ins, tipo: 'vazamento', material: 'destaque-vazamento' }, [x, y, 110], [x, y, 160], 9));
          }
        }
      }
    }
    // o que não é ponto na parede
    if (def.item === 'aquecedor' || def.item === 'solar') {
      const zq = def.item === 'solar' ? pe + 20 : 150;
      if (def.item === 'solar') {
        pecas.push(bloco({ ...arq, tipo: 'laje', material: 'laje' }, { x1: 0, x2: Math.min(W, 420), y1: 0, y2: 220, z1: pe, z2: pe + 10 }));
        const placas = Math.min(4, Math.max(2, mostrados * 2));
        for (let j = 0; j < placas; j += 1) {
          const x1 = 20 + j * 100;
          if (x1 + 95 > Math.min(W, 420)) break;
          pecas.push(peca({ ...ins, tipo: 'placa-solar', material: 'painel-solar', faces: [poligono([[x1, 120, pe + 15], [x1 + 95, 120, pe + 15], [x1 + 95, 30, pe + 60], [x1, 30, pe + 60]], [0, 0.5, 1])] }));
        }
        pecas.push(cilindro({ ...ins, tipo: 'boiler', material: 'inox' }, { x: 60, y: 175, raio: 35, z1: pe + 10, z2: pe + 120, lados: 12 }));
      } else {
        caixaNaParede({ parede: 'fundo', a: 90 }, { largura: 40, altura: 60, z1: zq, fundo: 20, material: 'aparelho', tipo: 'aquecedor' });
      }
      const zs = def.item === 'solar' ? zt : zq;
      const [x0, y0] = def.item === 'solar' ? [60, yF] : [90, yF];
      pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: 'agua-quente' }, [[x0, y0, def.item === 'solar' ? pe + 10 : zq + 60], [x0, y0, zt - 6], [xE, yF, zt - 6], [xE, Math.max(...pontos.map((p) => (p.parede === 'esquerda' ? p.a : 60))), zt - 6]], 7));
      for (const p of pontos.slice(0, Math.max(2, mostrados))) {
        pecas.push(barra({ ...ins, tipo: 'linha', contorno: false, material: 'agua-quente' }, naParede(p, zt - 6), naParede(p, 110), 7));
        caixaNaParede(p, { largura: 10, altura: 10, z1: 105, material: 'agua-quente' });
      }
      void zs;
    }
    if (def.item === 'bomba') {
      caixaDagua();
      for (let k = 0; k < Math.min(3, mostrados); k += 1) {
        const x = -70 - k * 70;
        pecas.push(bloco({ ...ins, tipo: 'bomba', material: 'aparelho' }, { x1: x - 25, x2: x + 25, y1: 60, y2: 100, z1: CHAO, z2: CHAO + 40 }));
        pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: 'agua-fria' }, [[x, 80, CHAO + 40], [x, 80, pe + 60], [10, 60, pe + 60]], 7));
      }
    }
    if (def.item === 'caixa') {
      for (const p of pontos.slice(0, 3)) { desce(p, 60); caixaNaParede(p, { largura: 10, altura: 10, z1: 55, material: mat }); }
    }
    if (def.item === 'gordura') {
      pecas.push(...bancadaComCuba(arq, { x1: 60, x2: 220, y0: 15 }));
      for (let k = 0; k < Math.min(3, mostrados); k += 1) {
        const x = 120 + k * 120;
        pecas.push(bloco({ camada: 'arquitetura', tipo: 'caixa-de-gordura', material: 'concreto-claro' }, { x1: x - 30, x2: x + 30, y1: L + 60, y2: L + 120, z1: CHAO, z2: CHAO + 4 }));
        pecas.push(cilindro({ ...ins, tipo: 'caixa-de-gordura', material: 'concreto' }, { x, y: L + 90, raio: 28, z1: CHAO - 60, z2: CHAO - 1, lados: 10, tampa: false }));
      }
      pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: 'esgoto' }, [[100, 40, 85], [100, 40, -25], [120, L + 60, -30]], 8));
      pecas.push(bloco({ camada: 'terreno', tipo: 'terreno', material: 'terreno', contorno: false, opacidade: 0.5 }, { x1: -150, x2: W + 150, y1: L, y2: L + 250, z1: CHAO - 30, z2: CHAO }, ['+z', '+y', '-x', '+x']));
    }
    if (def.item === 'entrada') {
      const xp = Math.round(W * 0.75);
      const yp = L + 250;
      pecas.push(bloco({ ...ins, tipo: 'poste', material: 'concreto' }, { x1: xp - 8, x2: xp + 8, y1: yp - 8, y2: yp + 8, z1: CHAO, z2: 650 }));
      pecas.push(bloco({ ...arq, tipo: 'mureta', material: 'bloco' }, { x1: xp - 60, x2: xp + 60, y1: yp - 30, y2: yp - 12, z1: CHAO, z2: 160 }));
      pecas.push(bloco({ ...ins, tipo: 'medidor', material: 'quadro' }, { x1: xp - 25, x2: xp + 25, y1: yp - 12, y2: yp - 4, z1: 80, z2: 140 }));
      pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: mat }, [[xp, yp - 20, 80], [xp, yp - 20, -30], [xE + 4, yp - 20, -30], [xE + 4, L - 130, -30], [xE + 4, L - 130, 120]], 7));
      pecas.push(barra({ ...ins, tipo: 'fio', material: 'ferro' }, [xp, yp, 640], [xp + 400, yp + 300, 700], 1.5));
      itens.push('poste, caixa do medidor e a ligação até o quadro');
    }
    if (def.item === 'haste') {
      for (let k = 0; k < Math.min(3, mostrados); k += 1) {
        const x = 60 + k * 300;
        pecas.push(barra({ ...ins, tipo: 'haste', material: 'cobre' }, [x, L + 80, CHAO + 10], [x, L + 80, CHAO - 240], 2.5));
        pecas.push(bloco({ ...arq, tipo: 'caixa', material: 'concreto-claro' }, { x1: x - 15, x2: x + 15, y1: L + 65, y2: L + 95, z1: CHAO, z2: CHAO + 4 }));
      }
      pecas.push(...trilha({ ...ins, tipo: 'linha', contorno: false, material: 'cobre' }, [[xE + 4, L - 130, 120], [xE + 4, L - 130, -30], [xE + 4, L + 80, -30], [60 + 300 * (Math.min(3, mostrados) - 1), L + 80, -30]], 4));
      pecas.push(bloco({ camada: 'terreno', tipo: 'terreno', material: 'terreno', contorno: false, opacidade: 0.5 }, { x1: -150, x2: W + 150, y1: L, y2: L + 250, z1: CHAO - 30, z2: CHAO }, ['+z', '+y', '-x', '+x']));
    }
    itens.push(`${quantos} ${quantos === 1 ? 'ponto' : 'pontos'}`);
  }
  if (def.forro) pecas.push(bloco({ camada: 'cobertura', tipo: 'forro', material: 'forro', opacidade: 0.35 }, { x1: 0, x2: W, y1: 0, y2: L, z1: pe, z2: pe + 4 }));
  pecas.push(...terreno({}, { x1: 0, x2: W, y1: 0, y2: L, margem: 120 }).filter((p) => !(def.item === 'entrada' || def.item === 'haste' || def.item === 'gordura' || def.item === 'esgoto') || p.caixa.y1 < L));
  void origem;
  const cena = montarCena(pecas.filter(Boolean));
  const resumo = [
    linha('medidas', 'Serviço', def.nome),
    ...(itens.length ? [linha('medidas', 'No desenho', itens.join('; '))] : []),
    linha('medidas', 'Linhas', `${NOME_DA_REDE[def.rede]}${esgoto && def.rede !== 'esgoto' ? ' e esgoto' : ''} (camada de instalações)`),
  ];
  return { ...cena, titulo: modelo.nome, tipo, medidas: { largura: W, comprimento: L, peDireito: pe, pavimentos: 1 }, telhado: null, estrutura: null, temPlanta: false, rotuloDaCobertura: def.forro ? 'forro' : null, presumidos, resumo };
}

// ───────────────────────── as receitas ─────────────────────────

/**
 * As receitas por tipo de obra. Somar um tipo é somar uma função (tipo, parametrosCompletos, ctx) → cena; ctx traz
 * {modelo, presumido (campos que ficaram no padrão), orcamento ({itens, etapas, locais}|null), opcoes}.
 */
export const RECEITAS = Object.freeze({
  ...Object.fromEntries(TIPOS_DE_CASA.map((t) => [t, receitaCasa])),
  galpao: receitaGalpao,
  'serralheria-cobertura': receitaCoberturaMetalica,
  'serralheria-mezanino': receitaMezanino,
  predio: receitaPredio,
  piscina: receitaPiscina,
  laje: receitaLaje,
  muro: receitaMuro,
  cerca: receitaCerca,
  calcada: receitaCalcada,
  cobertura: receitaCobertura,
  curral: receitaCurral,
  fossa: receitaFossa,
  'reforma-banheiro': receitaReformaDeComodo,
  'reforma-cozinha': receitaReformaDeComodo,
  'apartamento-acabamento': receitaApartamento,
  'apartamento-reforma': receitaApartamento,
  'serralheria-alambrado': receitaAlambrado,
  'serralheria-escada': receitaEscadaMetalica,
  'serralheria-grade': receitaGrade,
  'serralheria-guarda-corpo': receitaGuardaCorpo,
  'serralheria-portao': receitaPortao,
  'esquadria-janela': receitaJanela,
  'esquadria-porta': receitaPorta,
  'vidro-box': receitaBox,
  'vidro-sacada': receitaSacada,
  'vidro-espelho': receitaEspelho,
  'vidro-sob-medida': receitaVidroSobMedida,
  ...Object.fromEntries(Object.keys(INSTALACOES).map((t) => [t, receitaInstalacao])),
});

/** O texto de quando o tipo ainda não tem 3D. */
export const TEXTO_SEM_RECEITA = 'O 3D deste tipo de obra chega em breve.';

/** O tipo de obra já tem 3D? */
export function temReceita(tipo) {
  return Object.hasOwn(RECEITAS, String(tipo ?? ''));
}

/** Os tipos que usam a planta escolhida (obra.planta), quando ela existe. */
export function usaPlanta(tipo) {
  return TIPOS_DE_CASA.includes(String(tipo ?? ''));
}

/**
 * A cena 3D da obra.
 * @param {string} tipo
 * @param {Record<string, unknown>} parametros os parâmetros da obra (os mesmos do orçamento)
 * @param {{modelo?: object, bases?: {modelos: object[], composicoes: object}, orcamento?: {itens?: object[],
 *   etapas?: object[], locais?: object[]}, opcao?: object, camadas?: string[], pavimentos?: number[]|'todos'}} [opcoes]
 *   modelo ou bases.modelos: o modelo do tipo; orcamento: a planilha da obra (sem ela, a estimativa do app com as
 *   bases); opcao: a planta escolhida (casa); camadas: as que a tela mostra (a estrutura recorta as paredes).
 * @returns {null|{semReceita: true, texto: string}|object} a cena (pecas, caixa, camadas, rotulos, titulo, resumo,
 *   presumidos, medidas, telhado, estrutura, temPlanta, rotuloDaCobertura) para filtrarCamadas e cena().
 */
export function receita3d(tipo, parametros = {}, opcoes = {}) {
  const t = String(tipo ?? '');
  if (!temReceita(t)) return { semReceita: true, texto: TEXTO_SEM_RECEITA };
  const modelo = modeloDoTipo(t, opcoes);
  if (!modelo) return null;
  const { parametros: completos, faltou, presumido } = completar({ ...(parametros || {}), tipo: t }, modelo);
  if (faltou.length) return { faltou, texto: 'Faltam medidas da obra para montar o 3D.' };
  const orcamento = orcamentoDe(t, completos, opcoes);
  const cena = RECEITAS[t](t, completos, { modelo, presumido, orcamento, opcoes });
  if (!cena || !cena.caixa) return null;
  return { ...cena, titulo: limparNome(cena.titulo), textoDoEstudo: TEXTO_DO_ESTUDO };
}
