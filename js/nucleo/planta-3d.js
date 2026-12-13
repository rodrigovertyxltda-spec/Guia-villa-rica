// Planta 3D (Marco 5): a maquete da planta escolhida, montada em faces 3D, e a câmera que a desenha num canvas 2D.
//
// Regra pura: sem tela, sem banco, sem relógio e sem sorteio. A mesma opção e a mesma câmera dão sempre as mesmas
// faces, na mesma ordem.
//
// De onde vem: a opção que a obra escolheu (gerarPlantas de js/nucleo/planta.js, com as preferências guardadas na
// obra). O que vira 3D:
// - o piso de cada cômodo, com a cor da zona (dados/plantas.json, coresDoPiso);
// - as paredes com a espessura e o pé-direito, com os VÃOS das portas (até a altura da porta) e das janelas (do
//   peitoril até o alto da janela) recortados; marcos simples nas portas e nas janelas, e o vidro da janela;
// - a soleira no vão de cada porta (o piso continua por baixo dela);
// - a bancada da cozinha integrada;
// - no sobrado, a escada em degraus (blocos) e o pavimento de cima por cima, com a laje como piso dele (a laje tem o
//   vão da escada);
// - SEM telhado: é uma maquete aberta, para ver dentro.
//
// Unidades e eixos: CENTÍMETROS INTEIROS, os mesmos da planta. x da esquerda para a direita; y do FUNDO (0) para a
// FRENTE (a rua); z para cima, a partir do piso do térreo.
//
// A mesma câmera e o mesmo desenho servem para o 3D de qualquer obra (js/nucleo/obra-3d.js): a cena pode trazer, além
// das faces dos lados da caixa, faces com uma NORMAL qualquer (o telhado inclinado, a tesoura, a copa da árvore), e
// cada peça pode ter um NÍVEL (a telha fica por cima do que está embaixo dela quando o plano não separa as duas).
//
// O desenho usa o algoritmo do pintor: cada peça é uma caixa alinhada aos eixos, e as caixas não se sobrepõem. Duas
// peças cujas sombras na tela se cruzam são ordenadas pelo plano que as separa (a câmera de um lado ou do outro);
// as outras, pela distância até a câmera, com desempate pelo número da peça (estável e determinístico).

import { REFERENCIAS } from './planta.js';

/** Medidas da maquete (referência para o desenho, em cm). */
export const REFERENCIAS_3D = Object.freeze({
  laje: 12, // espessura da laje entre os pavimentos (o piso do de cima)
  base: 10, // a base da maquete, embaixo do térreo
  marco: 5, // largura do marco da porta e da janela
  saliencia: 1, // quanto o marco passa da face da parede, de cada lado
  vidro: 2, // espessura do vidro da janela
  bancada: 90, // altura da bancada
  verga: 10, // o mínimo de parede que fica em cima de um vão
});

/** A câmera de quando a tela abre: um pouco de lado e de cima. */
export const CAMERA_INICIAL = Object.freeze({ azimute: 35, inclinacao: 35, zoom: 1, projecao: 'perspectiva' });

/** Limites da câmera: a inclinação vai de quase no chão (10°) até por cima (90°). */
export const LIMITES_DA_CAMERA = Object.freeze({ inclinacaoMinima: 10, inclinacaoMaxima: 90, zoomMinimo: 0.6, zoomMaximo: 4 });

/** As vistas prontas. Frente: da rua; Lado: do lado direito; Por cima: como a planta no papel. */
export const VISTAS = Object.freeze({
  inicial: Object.freeze({ azimute: 35, inclinacao: 35 }),
  frente: Object.freeze({ azimute: 0, inclinacao: 30 }),
  lado: Object.freeze({ azimute: 90, inclinacao: 30 }),
  cima: Object.freeze({ azimute: 0, inclinacao: 90 }),
});

/**
 * A luz é fixa (de cima, da frente e da esquerda): cada lado de peça recebe um tom. Girar a maquete muda o que se vê,
 * não de onde vem a luz.
 */
export const LUZ_POR_LADO = Object.freeze({ '+z': 1, '+y': 0.86, '-x': 0.78, '+x': 0.66, '-y': 0.58 });

const PROJECOES = Object.freeze(['perspectiva', 'isometrica']);
const DISTANCIA_DA_PERSPECTIVA = 3.5; // a câmera fica a 3,5 raios da maquete: perspectiva leve
const LIMITES = Object.freeze({ medida: 20000, pavimentos: 4, comodos: 120, paredes: 600, portas: 300, janelas: 300 });
const NOME_MAXIMO = 40;

// ───────────────────────── leitura da opção ─────────────────────────

function inteiro(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function positivo(v) {
  const n = inteiro(v);
  return n !== null && n > 0 ? n : null;
}

function entre(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function lista(v, max) {
  return Array.isArray(v) && v.length <= max ? v : null;
}

/**
 * Texto de fora (nome do cômodo) limpo para virar rótulo: sem caracteres de controle, espaços juntos, até 40 letras.
 * Continua sendo TEXTO: quem desenha usa fillText (nunca HTML).
 * @param {unknown} texto
 * @returns {string}
 */
export function limparNome(texto) {
  const limpo = String(texto ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(limpo).slice(0, NOME_MAXIMO).join('');
}

/**
 * A opção tem o formato que a maquete entende (medidas positivas e listas de tamanho razoável)?
 * @param {unknown} opcao
 * @returns {boolean}
 */
export function validarOpcao(opcao) {
  if (!opcao || typeof opcao !== 'object') return false;
  const W = positivo(opcao.largura);
  const L = positivo(opcao.comprimento);
  if (!W || !L || W > LIMITES.medida || L > LIMITES.medida) return false;
  const pavs = lista(opcao.pavimentos, LIMITES.pavimentos);
  if (!pavs || !pavs.length) return false;
  return pavs.every((p) => p && typeof p === 'object'
    && lista(p.comodos, LIMITES.comodos) && lista(p.paredes, LIMITES.paredes)
    && (p.portas === undefined || lista(p.portas, LIMITES.portas))
    && (p.janelas === undefined || lista(p.janelas, LIMITES.janelas)));
}

/** O id da opção que a obra guardou (obra.planta.opcao pode ser o id ou a própria opção). */
function idDaEscolha(planta) {
  const escolha = planta && typeof planta === 'object' ? planta.opcao : null;
  if (typeof escolha === 'string') return escolha;
  if (escolha && typeof escolha === 'object' && typeof escolha.id === 'string') return escolha.id;
  return null;
}

/**
 * A obra já escolheu uma opção de planta (obra.planta = {opcao, preferencias, assinatura, escolhidaEm})?
 * @param {object} obra
 * @returns {boolean}
 */
export function temPlantaEscolhida(obra) {
  return Boolean(idDaEscolha(obra && obra.planta));
}

/** As preferências guardadas na escolha (só um objeto simples; quem valida é gerarPlantas). */
export function preferenciasDaEscolha(planta) {
  const p = planta && typeof planta === 'object' ? planta.preferencias : null;
  return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
}

/**
 * A opção escolhida para a maquete. A tela da planta guarda a opção INTEIRA na obra (obra.planta.opcao, o mesmo
 * desenho que a pessoa viu): ela vale. Quando a obra guardou só o id ('A', 'B' ou 'C'), vale a opção de mesmo id entre
 * as que gerarPlantas devolve agora (com as preferências guardadas na escolha).
 * @param {{opcao: string|object, preferencias?: object}} planta obra.planta
 * @param {{opcoes: object[]}} [gerado] gerarPlantas(entrada, preferenciasDaEscolha(planta)); só para o id guardado
 * @returns {{opcao: object, deNovo: boolean}|null} deNovo: a opção saiu de gerarPlantas agora (não da obra)
 */
export function opcaoDaObra(planta, gerado) {
  const id = idDaEscolha(planta);
  if (!id) return null;
  if (planta.opcao && typeof planta.opcao === 'object' && validarOpcao(planta.opcao)) return { opcao: planta.opcao, deNovo: false };
  const opcoes = Array.isArray(gerado && gerado.opcoes) ? gerado.opcoes.filter(validarOpcao) : [];
  const mesmoId = opcoes.find((o) => o.id === id);
  return mesmoId ? { opcao: mesmoId, deNovo: true } : null;
}

// ───────────────────────── intervalos ─────────────────────────

/** [a, b] menos a união de `cortes` (lista de [c, d]); devolve os pedaços que sobram, em ordem. */
function subtrair(a, b, cortes) {
  let partes = [[a, b]];
  for (const [c, d] of cortes) {
    const novas = [];
    for (const [p, q] of partes) {
      if (d <= p || c >= q) { novas.push([p, q]); continue; }
      if (c > p) novas.push([p, c]);
      if (d < q) novas.push([d, q]);
    }
    partes = novas;
  }
  return partes.filter(([p, q]) => q > p);
}

function mesmosIntervalos(a, b) {
  return a.length === b.length && a.every((x, i) => x[0] === b[i][0] && x[1] === b[i][1]);
}

// ───────────────────────── peças e faces ─────────────────────────

/**
 * Uma face retangular no plano de um lado da caixa. `r1` e `r2` são as faixas dos outros dois eixos, nesta ordem:
 * ±x → (y, z); ±y → (x, z); +z → (x, y). Os pontos são [x, y, z].
 */
function face(lado, valor, r1, r2) {
  const [a, b] = r1;
  const [c, d] = r2;
  if (!(b > a) || !(d > c)) return null;
  let pontos;
  if (lado === '+x' || lado === '-x') pontos = [[valor, a, c], [valor, b, c], [valor, b, d], [valor, a, d]];
  else if (lado === '+y' || lado === '-y') pontos = [[a, valor, c], [b, valor, c], [b, valor, d], [a, valor, d]];
  else pontos = [[a, c, valor], [b, c, valor], [b, d, valor], [a, d, valor]];
  return { lado, pontos };
}

/** As faces de uma caixa inteira, só dos lados pedidos (o de baixo nunca aparece: a câmera fica sempre por cima). */
function facesDaCaixa(c, lados) {
  const out = [];
  for (const lado of lados) {
    let f = null;
    if (lado === '-x') f = face(lado, c.x1, [c.y1, c.y2], [c.z1, c.z2]);
    else if (lado === '+x') f = face(lado, c.x2, [c.y1, c.y2], [c.z1, c.z2]);
    else if (lado === '-y') f = face(lado, c.y1, [c.x1, c.x2], [c.z1, c.z2]);
    else if (lado === '+y') f = face(lado, c.y2, [c.x1, c.x2], [c.z1, c.z2]);
    else if (lado === '+z') f = face(lado, c.z2, [c.x1, c.x2], [c.y1, c.y2]);
    if (f) out.push(f);
  }
  return out;
}

/** A caixa (fina) de uma face sozinha. */
function caixaDaFace(f) {
  const xs = f.pontos.map((p) => p[0]);
  const ys = f.pontos.map((p) => p[1]);
  const zs = f.pontos.map((p) => p[2]);
  return { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys), z1: Math.min(...zs), z2: Math.max(...zs) };
}

const LADOS_DE_PE = Object.freeze(['-x', '+x', '-y', '+y', '+z']);
const LADOS_EM_VOLTA = Object.freeze(['-x', '+x', '-y', '+y']);

/** Cor do piso pela zona (dados/plantas.json). */
function corDaZona(zona, ref) {
  const cores = ref.coresDoPiso || REFERENCIAS.coresDoPiso;
  return Object.hasOwn(cores, zona) ? cores[zona] : cores.circulacao;
}

function zonaDoTipo(tipo, ref, padrao) {
  const t = ref.tipos && Object.hasOwn(ref.tipos, tipo) ? ref.tipos[tipo] : null;
  return t && t.zona ? t.zona : padrao;
}

/** O retângulo de um cômodo ou de uma parte: {x1, y1, x2, y2} em cm inteiros, ou null. */
function retangulo(r) {
  if (!r || typeof r !== 'object') return null;
  let x1 = inteiro(r.x1 ?? r.x);
  let y1 = inteiro(r.y1 ?? r.y);
  let x2 = inteiro(r.x2 ?? (r.x !== undefined && r.largura !== undefined ? Number(r.x) + Number(r.largura) : null));
  let y2 = inteiro(r.y2 ?? (r.y !== undefined && r.comprimento !== undefined ? Number(r.y) + Number(r.comprimento) : null));
  if (x1 === null || y1 === null || x2 === null || y2 === null) return null;
  if (x2 < x1) [x1, x2] = [x2, x1];
  if (y2 < y1) [y1, y2] = [y2, y1];
  if (x2 - x1 < 1 || y2 - y1 < 1) return null;
  return { x1, y1, x2, y2 };
}

/** As faces que sobram nos lados de um grupo de retângulos que se tocam (a laje em pedaços em volta do vão da escada). */
function ladosExpostos(rets) {
  const resultado = rets.map(() => []);
  rets.forEach((r, i) => {
    const outros = rets.filter((_, j) => j !== i);
    const lados = [
      { lado: '-x', valor: r.x1, de: r.y1, ate: r.y2, toca: (o) => o.x2 === r.x1, faixa: (o) => [o.y1, o.y2] },
      { lado: '+x', valor: r.x2, de: r.y1, ate: r.y2, toca: (o) => o.x1 === r.x2, faixa: (o) => [o.y1, o.y2] },
      { lado: '-y', valor: r.y1, de: r.x1, ate: r.x2, toca: (o) => o.y2 === r.y1, faixa: (o) => [o.x1, o.x2] },
      { lado: '+y', valor: r.y2, de: r.x1, ate: r.x2, toca: (o) => o.y1 === r.y2, faixa: (o) => [o.x1, o.x2] },
    ];
    for (const l of lados) {
      const cortes = outros.filter(l.toca).map(l.faixa);
      for (const [a, b] of subtrair(l.de, l.ate, cortes)) resultado[i].push({ lado: l.lado, valor: l.valor, de: a, ate: b });
    }
  });
  return resultado;
}

/**
 * A maquete da opção: as peças (caixas alinhadas aos eixos) com as faces que aparecem, e os rótulos dos cômodos.
 * @param {object} opcao uma opção de gerarPlantas
 * @param {{pavimentos?: 'todos'|number[], referencias?: object, cortes?: {pilares?: object[], viga?: number}}} [o]
 *   pavimentos: os índices a mostrar; cortes (a camada da estrutura do 3D da obra): pilares [{pavimento, parede, a1,
 *   a2}] tiram da parede o trecho [a1, a2] do eixo dela, na altura toda; viga (cm) tira a faixa de cima de toda parede.
 *   Quem desenha o pilar e a viga no lugar é js/nucleo/obra-3d.js.
 * @returns {null|{largura: number, comprimento: number, peDireito: number, laje: number, pavimentos: object[],
 *   visiveis: number[], pecas: object[], rotulos: object[], caixa: object}}
 *   pecas: [{i, id, tipo, material, pavimento, cor|null, contorno, caixa: {x1, x2, y1, y2, z1, z2},
 *   faces: [{lado: '+x'|'-x'|'+y'|'-y'|'+z', pontos: [[x, y, z] × 4]}]}]; tipo: base, laje, piso, soleira, parede,
 *   marco, vidro, bancada, degrau. cor: só no piso e na soleira (a da zona); nas outras, quem desenha escolhe pelo
 *   material. rotulos: [{texto, area, pavimento, ponto: [x, y, z]}] (só do pavimento visível mais alto).
 */
export function maquete(opcao, o = {}) {
  if (!validarOpcao(opcao)) return null;
  const ref = o.referencias && typeof o.referencias === 'object' && o.referencias.coresDoPiso ? o.referencias : REFERENCIAS;
  const R3 = REFERENCIAS_3D;
  const pavs = opcao.pavimentos;
  const W = positivo(opcao.largura);
  const L = positivo(opcao.comprimento);
  const pe = entre(positivo(opcao.peDireito) || ref.peDireito || 280, 200, 1500);
  const andar = pe + R3.laje;
  const todos = pavs.map((_, i) => i);
  let visiveis = Array.isArray(o.pavimentos)
    ? [...new Set(o.pavimentos.filter((i) => Number.isInteger(i) && i >= 0 && i < pavs.length))].sort((a, b) => a - b)
    : todos;
  if (!visiveis.length) visiveis = todos;

  const pecas = [];
  const rotulos = [];
  const adicionar = (tipo, material, pavimento, caixa, faces, extra = {}) => {
    const validas = faces.filter(Boolean);
    if (!validas.length) return null;
    const p = {
      i: pecas.length, id: `p${pavimento}-${tipo}-${pecas.length}`, tipo, material, pavimento,
      cor: extra.cor || null, contorno: extra.contorno !== false, caixa, faces: validas,
    };
    pecas.push(p);
    return p;
  };

  for (const k of visiveis) {
    const pav = pavs[k];
    const base = k * andar;
    const Wk = positivo(pav.largura) || W;
    const Lk = positivo(pav.comprimento) || L;
    const comodos = pav.comodos.filter((c) => c && typeof c === 'object');
    const porId = new Map(comodos.map((c) => [String(c.id), c]));
    const paredes = pav.paredes.map((p, idx) => ({ idx, ret: retangulo(p), p })).filter((x) => x.ret);
    const escadaDeBaixo = k > 0 ? retangulo(pavs[k - 1].escada) : null;

    // a base (térreo) ou a laje (piso do pavimento de cima, com o vão da escada que vem de baixo)
    // As duas são só os lados (o tampo fica coberto pelo piso e pelas paredes): cada lado vira uma peça fina, para a
    // ordem do desenho não dar volta (uma laje inteira passa por cima de uma parede e por trás da escada).
    if (k === 0) {
      const caixa = { x1: 0, x2: Wk, y1: 0, y2: Lk, z1: -R3.base, z2: 0 };
      for (const f of facesDaCaixa(caixa, LADOS_EM_VOLTA)) adicionar('base', 'base', k, caixaDaFace(f), [f]);
    } else {
      const v = escadaDeBaixo
        ? { x1: entre(escadaDeBaixo.x1, 0, Wk), x2: entre(escadaDeBaixo.x2, 0, Wk), y1: entre(escadaDeBaixo.y1, 0, Lk), y2: entre(escadaDeBaixo.y2, 0, Lk) }
        : null;
      const rets = [];
      if (v && v.x2 > v.x1 && v.y2 > v.y1) {
        if (v.y1 > 0) rets.push({ x1: 0, x2: Wk, y1: 0, y2: v.y1 });
        if (v.y2 < Lk) rets.push({ x1: 0, x2: Wk, y1: v.y2, y2: Lk });
        if (v.x1 > 0) rets.push({ x1: 0, x2: v.x1, y1: v.y1, y2: v.y2 });
        if (v.x2 < Wk) rets.push({ x1: v.x2, x2: Wk, y1: v.y1, y2: v.y2 });
      } else {
        rets.push({ x1: 0, x2: Wk, y1: 0, y2: Lk });
      }
      const z1 = base - R3.laje;
      const lados = ladosExpostos(rets);
      rets.forEach((r, i) => {
        for (const l of lados[i]) {
          const f = face(l.lado, l.valor, [l.de, l.ate], [z1, base]);
          if (f) adicionar('laje', 'laje', k, caixaDaFace(f), [f]);
        }
      });
    }

    // o piso de cada cômodo (no pavimento de cima, a escada é o vão: sem piso)
    for (const c of comodos) {
      if (k > 0 && c.tipo === 'escada') continue;
      const partes = Array.isArray(c.partes) && c.partes.length ? c.partes : [c];
      for (const parte of partes) {
        const r = retangulo(parte);
        if (!r) continue;
        const zona = parte === c ? (c.zona || zonaDoTipo(c.tipo, ref, 'circulacao')) : zonaDoTipo(parte.tipo, ref, c.zona || 'circulacao');
        const caixa = { ...r, z1: base, z2: base };
        adicionar('piso', 'piso', k, caixa, [face('+z', base, [r.x1, r.x2], [r.y1, r.y2])], { cor: corDaZona(zona, ref), contorno: false });
      }
      const b = retangulo(c.bancada);
      if (b) {
        const caixa = { ...b, z1: base, z2: base + R3.bancada };
        adicionar('bancada', 'bancada', k, caixa, facesDaCaixa(caixa, LADOS_DE_PE));
      }
    }

    // as aberturas de cada parede (portas e janelas), já com a altura do vão
    const aberturas = new Map();
    const abrir = (idx, item) => {
      if (!aberturas.has(idx)) aberturas.set(idx, []);
      aberturas.get(idx).push(item);
    };
    const portas = Array.isArray(pav.portas) ? pav.portas : [];
    const janelas = Array.isArray(pav.janelas) ? pav.janelas : [];
    for (const d of portas) {
      if (!d || typeof d !== 'object') continue;
      const alto = Math.min(positivo(d.altura) || 210, pe - R3.verga);
      if (alto <= 0) continue;
      abrir(inteiro(d.parede), { tipo: 'porta', marco: d.tipo !== 'vao', item: d, z1: 0, z2: alto, ret: retangulo(d) });
    }
    for (const j of janelas) {
      if (!j || typeof j !== 'object') continue;
      const peitoril = Math.max(0, inteiro(j.peitoril) ?? 100);
      const topo = Math.min(peitoril + (positivo(j.altura) || 100), pe - R3.verga);
      if (topo <= peitoril) continue;
      abrir(inteiro(j.parede), { tipo: 'janela', marco: true, item: j, z1: peitoril, z2: topo, ret: retangulo(j) });
    }

    // a estrutura (pilares e viga) no lugar de um pedaço da parede
    const cortes = o.cortes && typeof o.cortes === 'object' ? o.cortes : null;
    if (cortes) {
      const viga = positivo(cortes.viga);
      for (const w of paredes) {
        if (viga) abrir(w.idx, { tipo: 'viga', marco: false, item: null, z1: Math.max(0, pe - viga), z2: pe, ret: null });
      }
      for (const c of Array.isArray(cortes.pilares) ? cortes.pilares : []) {
        if (!c || c.pavimento !== k) continue;
        const a1 = inteiro(c.a1);
        const a2 = inteiro(c.a2);
        if (a1 === null || a2 === null || a2 <= a1) continue;
        abrir(inteiro(c.parede), { tipo: 'pilar', marco: false, item: null, z1: 0, z2: pe, a1, a2 });
      }
    }

    const dentroDeOutraParede = (x, y, eu) => paredes.some((w) => w.idx !== eu && x > w.ret.x1 && x < w.ret.x2 && y > w.ret.y1 && y < w.ret.y2);

    for (const w of paredes) {
      const r = w.ret;
      const horizontal = w.p.orientacao === 'h' || (w.p.orientacao !== 'v' && r.x2 - r.x1 >= r.y2 - r.y1);
      // eixo da parede (a) e espessura (t)
      const [a1, a2] = horizontal ? [r.x1, r.x2] : [r.y1, r.y2];
      const [t1, t2] = horizontal ? [r.y1, r.y2] : [r.x1, r.x2];
      const caixaDe = (b1, b2, s1, s2, z1, z2) => (horizontal
        ? { x1: b1, x2: b2, y1: s1, y2: s2, z1: base + z1, z2: base + z2 }
        : { x1: s1, x2: s2, y1: b1, y2: b2, z1: base + z1, z2: base + z2 });
      const ladoMenos = horizontal ? '-x' : '-y';
      const ladoMais = horizontal ? '+x' : '+y';
      const faceDaPonta = (lado, valor, z1, z2) => (horizontal
        ? face(lado, valor, [t1, t2], [base + z1, base + z2])
        : face(lado, valor, [t1, t2], [base + z1, base + z2]));
      const facesCompridas = (c) => (horizontal ? facesDaCaixa(c, ['-y', '+y', '+z']) : facesDaCaixa(c, ['-x', '+x', '+z']));

      const abs = (aberturas.get(w.idx) || [])
        .map((ab) => {
          if (ab.tipo === 'pilar') return { ...ab, a1: entre(ab.a1, a1, a2), a2: entre(ab.a2, a1, a2) };
          const ret = ab.ret || r;
          const [b1, b2] = horizontal ? [ret.x1, ret.x2] : [ret.y1, ret.y2];
          return { ...ab, a1: entre(b1, a1, a2), a2: entre(b2, a1, a2) };
        })
        .filter((ab) => ab.a2 - ab.a1 >= 1)
        .sort((x, y) => x.a1 - y.a1 || x.a2 - y.a2);

      // colunas entre os cortes; cada coluna guarda o que fica de pé em z
      const marcas = [...new Set([a1, a2, ...abs.flatMap((ab) => [ab.a1, ab.a2])])].sort((x, y) => x - y);
      const colunas = [];
      for (let i = 0; i + 1 < marcas.length; i += 1) {
        const c1 = marcas[i];
        const c2 = marcas[i + 1];
        const cortes = abs.filter((ab) => ab.a1 <= c1 && ab.a2 >= c2).map((ab) => [ab.z1, ab.z2]);
        const solidos = subtrair(0, pe, cortes);
        const ultima = colunas[colunas.length - 1];
        if (ultima && mesmosIntervalos(ultima.solidos, solidos)) ultima.c2 = c2;
        else colunas.push({ c1, c2, solidos });
      }
      const meio = (t1 + t2) / 2;
      const ponta = (valor) => (horizontal ? dentroDeOutraParede(valor, meio, w.idx) : dentroDeOutraParede(meio, valor, w.idx));
      const pontaInicioEncostada = ponta(a1 - 0.5);
      const pontaFimEncostada = ponta(a2 + 0.5);

      colunas.forEach((col, ci) => {
        const antes = colunas[ci - 1];
        const depois = colunas[ci + 1];
        for (const [z1, z2] of col.solidos) {
          const caixa = caixaDe(col.c1, col.c2, t1, t2, z1, z2);
          const faces = facesCompridas(caixa);
          // ponta do começo: aparece onde a coluna de antes não tem parede (ou na quina de fora)
          const expostoAntes = antes ? subtrair(z1, z2, antes.solidos) : (pontaInicioEncostada ? [] : [[z1, z2]]);
          for (const [e1, e2] of expostoAntes) faces.push(faceDaPonta(ladoMenos, col.c1, e1, e2));
          const expostoDepois = depois ? subtrair(z1, z2, depois.solidos) : (pontaFimEncostada ? [] : [[z1, z2]]);
          for (const [e1, e2] of expostoDepois) faces.push(faceDaPonta(ladoMais, col.c2, e1, e2));
          adicionar('parede', 'parede', k, caixa, faces);
        }
      });

      // soleiras, marcos e vidros
      for (const ab of abs) {
        const largura = ab.a2 - ab.a1;
        if (ab.tipo === 'porta') {
          const caixa = caixaDe(ab.a1, ab.a2, t1, t2, 0, 0);
          const sala = porId.get(String((ab.item.entre || [])[0])) || porId.get(String((ab.item.entre || [])[1]));
          const zona = sala ? (sala.zona || zonaDoTipo(sala.tipo, ref, 'circulacao')) : 'circulacao';
          adicionar('soleira', 'soleira', k, caixa, [face('+z', base, [caixa.x1, caixa.x2], [caixa.y1, caixa.y2])], { cor: corDaZona(zona, ref), contorno: false });
        }
        if (!ab.marco || largura < R3.marco * 3) continue;
        const m = R3.marco;
        const s1 = t1 - R3.saliencia;
        const s2 = t2 + R3.saliencia;
        const lados = horizontal ? ['-x', '+x', '-y', '+y'] : ['-y', '+y', '-x', '+x'];
        if (ab.tipo === 'porta') {
          const alto = ab.z2;
          for (const [b1, b2] of [[ab.a1, ab.a1 + m], [ab.a2 - m, ab.a2]]) {
            const caixa = caixaDe(b1, b2, s1, s2, 0, alto - m);
            adicionar('marco', 'marco', k, caixa, facesDaCaixa(caixa, lados));
          }
          const verga = caixaDe(ab.a1, ab.a2, s1, s2, alto - m, alto);
          adicionar('marco', 'marco', k, verga, facesDaCaixa(verga, [...lados, '+z']));
        } else {
          const { z1, z2 } = ab;
          if (z2 - z1 < m * 3) continue;
          const peitoril = caixaDe(ab.a1, ab.a2, s1, s2, z1, z1 + m);
          adicionar('marco', 'marco', k, peitoril, facesDaCaixa(peitoril, [...lados, '+z']));
          for (const [b1, b2] of [[ab.a1, ab.a1 + m], [ab.a2 - m, ab.a2]]) {
            const caixa = caixaDe(b1, b2, s1, s2, z1 + m, z2 - m);
            adicionar('marco', 'marco', k, caixa, facesDaCaixa(caixa, lados));
          }
          const verga = caixaDe(ab.a1, ab.a2, s1, s2, z2 - m, z2);
          adicionar('marco', 'marco', k, verga, facesDaCaixa(verga, [...lados, '+z']));
          const v1 = Math.round((t1 + t2) / 2 - R3.vidro / 2);
          const vidro = caixaDe(ab.a1 + m, ab.a2 - m, v1, v1 + R3.vidro, z1 + m, z2 - m);
          adicionar('vidro', 'vidro', k, vidro, facesDaCaixa(vidro, horizontal ? ['-y', '+y'] : ['-x', '+x']), { contorno: false });
        }
      }
    }

    // a escada: sobe deste pavimento até o de cima (só quando existe um de cima)
    const escada = retangulo(pav.escada);
    if (escada && k + 1 < pavs.length && pav.escada.forma === 'U') {
      for (const bloco of degrausEmU(pav.escada, escada, andar)) {
        const caixa = { ...bloco.caixa, z1: base, z2: base + bloco.alto };
        const faces = facesDaCaixa(caixa, ['-x', '+x', '-y', '+y', '+z']);
        adicionar('degrau', 'degrau', k, caixa, faces);
      }
    } else if (escada && k + 1 < pavs.length) {
      const porX = pav.escada.eixo === 'x' || (pav.escada.eixo !== 'y' && escada.x2 - escada.x1 > escada.y2 - escada.y1);
      const [e1, e2] = porX ? [escada.x1, escada.x2] : [escada.y1, escada.y2];
      const N = entre(positivo(pav.escada.degraus) || ref.escada?.degraus || 16, 2, 40);
      const sobe = sobeParaOFim(pavs, k, escada, porX);
      const corrida = e2 - e1;
      const alturaDe = (i) => Math.round((andar * (i + 1)) / N);
      for (let i = 0; i < N; i += 1) {
        const d1 = Math.round((corrida * i) / N);
        const d2 = Math.round((corrida * (i + 1)) / N);
        if (d2 <= d1) continue;
        const [b1, b2] = sobe ? [e1 + d1, e1 + d2] : [e2 - d2, e2 - d1];
        const alto = alturaDe(i);
        const anterior = i > 0 ? alturaDe(i - 1) : 0;
        const caixa = porX
          ? { x1: b1, x2: b2, y1: escada.y1, y2: escada.y2, z1: base, z2: base + alto }
          : { x1: escada.x1, x2: escada.x2, y1: b1, y2: b2, z1: base, z2: base + alto };
        const lados = porX ? ['-y', '+y', '+z'] : ['-x', '+x', '+z'];
        const faces = facesDaCaixa(caixa, lados);
        // espelho do degrau: a parte acima do degrau de baixo; e as costas do último
        const ladoDeBaixo = sobe ? (porX ? '-x' : '-y') : (porX ? '+x' : '+y');
        const ladoDeCima = sobe ? (porX ? '+x' : '+y') : (porX ? '-x' : '-y');
        const valorDeBaixo = sobe ? b1 : b2;
        const valorDeCima = sobe ? b2 : b1;
        const largura = porX ? [escada.y1, escada.y2] : [escada.x1, escada.x2];
        faces.push(face(ladoDeBaixo, valorDeBaixo, largura, [base + anterior, base + alto]));
        if (i === N - 1) faces.push(face(ladoDeCima, valorDeCima, largura, [base, base + alto]));
        adicionar('degrau', 'degrau', k, caixa, faces);
      }
    }
  }

  // rótulos: os cômodos do pavimento visível mais alto
  const topo = visiveis[visiveis.length - 1];
  for (const c of pavs[topo].comodos) {
    const r = retangulo(c);
    const texto = limparNome(c && c.nome);
    if (!r || !texto) continue;
    const area = Number(c.area);
    rotulos.push({
      texto,
      area: Number.isFinite(area) && area > 0 ? Math.round(area * 10) / 10 : null,
      pavimento: topo,
      ponto: [(r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, topo * andar],
    });
  }

  const caixa = { x1: Infinity, x2: -Infinity, y1: Infinity, y2: -Infinity, z1: Infinity, z2: -Infinity };
  for (const p of pecas) {
    caixa.x1 = Math.min(caixa.x1, p.caixa.x1); caixa.x2 = Math.max(caixa.x2, p.caixa.x2);
    caixa.y1 = Math.min(caixa.y1, p.caixa.y1); caixa.y2 = Math.max(caixa.y2, p.caixa.y2);
    caixa.z1 = Math.min(caixa.z1, p.caixa.z1); caixa.z2 = Math.max(caixa.z2, p.caixa.z2);
  }
  if (!pecas.length) return null;
  return {
    largura: W,
    comprimento: L,
    peDireito: pe,
    laje: R3.laje,
    pavimentos: pavs.map((p, i) => ({ indice: i, nome: limparNome(p.nome) || `Pavimento ${i + 1}`, base: i * andar, topo: i * andar + pe })),
    visiveis,
    pecas,
    rotulos,
    caixa,
  };
}

/**
 * Os blocos da escada em "U": o primeiro lance sai do lado da circulação e sobe até o patamar (o patamar é o
 * último degrau do primeiro lance, na largura toda), e o segundo lance volta, do patamar até o piso de cima.
 * São tantos blocos quantos degraus.
 */
function degrausEmU(e, r, andar) {
  const porX = e.eixo === 'x';
  const N = entre(positivo(e.degraus) || 16, 2, 40);
  const [u1, u2] = porX ? [r.x1, r.x2] : [r.y1, r.y2];
  const [w1, w2] = porX ? [r.y1, r.y2] : [r.x1, r.x2];
  const L = u2 - u1;
  const W = w2 - w1;
  const P = Math.min(Math.max(0, positivo(e.patamar) || 0), Math.round(L / 2));
  const lance = Math.min(positivo(e.lance) || Math.round(W / 2), Math.round(W / 2));
  const R = L - P;
  const noFim = e.patamarNoFim !== false;
  // d1..d2: distância a partir da saída; volta o trecho [a, b] em coordenadas da planta
  const trecho = (d1, d2) => (noFim ? [u1 + d1, u1 + d2] : [u2 - d2, u2 - d1]);
  const ladoA = [w1, w1 + lance];
  const ladoB = [w2 - lance, w2];
  const [v1, v2] = e.primeiroLance === 'b' ? [ladoB, ladoA] : [ladoA, ladoB];
  const alturaDe = (i) => Math.round((andar * (i + 1)) / N);
  const caixaDe = ([a, b], [c, d]) => (porX ? { x1: a, x2: b, y1: c, y2: d } : { x1: c, x2: d, y1: a, y2: b });
  const N1 = Math.ceil(N / 2);
  const N2 = N - N1;
  const blocos = [];
  for (let i = 0; i < N1 - 1; i += 1) {
    const d1 = Math.round((R * i) / (N1 - 1));
    const d2 = Math.round((R * (i + 1)) / (N1 - 1));
    if (d2 > d1) blocos.push({ caixa: caixaDe(trecho(d1, d2), v1), alto: alturaDe(i) });
  }
  blocos.push({ caixa: caixaDe(trecho(R, L), [w1, w2]), alto: alturaDe(N1 - 1) });
  for (let j = 0; j < N2; j += 1) {
    // o segundo lance volta: o primeiro degrau dele fica junto do patamar
    const d1 = Math.round((R * (N2 - j - 1)) / N2);
    const d2 = Math.round((R * (N2 - j)) / N2);
    if (d2 > d1) blocos.push({ caixa: caixaDe(trecho(d1, d2), v2), alto: alturaDe(N1 + j) });
  }
  return blocos;
}

/**
 * Para que lado a escada sobe? Começa junto da passagem que chega nela neste pavimento; sem ela, termina junto da
 * passagem do pavimento de cima; sem as duas, começa na frente (eixo y) ou à esquerda (eixo x).
 * @returns {boolean} true: o primeiro degrau fica na ponta de menor coordenada
 */
function sobeParaOFim(pavs, k, escada, porX) {
  const meio = porX ? (escada.x1 + escada.x2) / 2 : (escada.y1 + escada.y2) / 2;
  const centroDaPassagem = (pav) => {
    if (!pav) return null;
    const sala = (pav.comodos || []).find((c) => c && c.tipo === 'escada');
    if (!sala) return null;
    const d = (pav.portas || []).find((p) => p && Array.isArray(p.entre) && p.entre.map(String).includes(String(sala.id)));
    const r = d ? retangulo(d) : null;
    if (!r) return null;
    return porX ? (r.x1 + r.x2) / 2 : (r.y1 + r.y2) / 2;
  };
  const aqui = centroDaPassagem(pavs[k]);
  if (aqui !== null && aqui !== meio) return aqui < meio;
  const emCima = centroDaPassagem(pavs[k + 1]);
  if (emCima !== null && emCima !== meio) return emCima > meio;
  return porX;
}

/**
 * As paredes de cada pavimento da opção, pelo eixo (para quem põe a estrutura no lugar: js/nucleo/obra-3d.js).
 * @param {object} opcao
 * @returns {Array<Array<{idx: number, horizontal: boolean, externa: boolean, a1: number, a2: number, t1: number, t2: number,
 *   inicioLivre: boolean, fimLivre: boolean, aberturas: Array<[number, number]>}>>|null}
 *   a1..a2: o trecho no eixo da parede (x na horizontal, y na vertical); t1..t2: a espessura; inicioLivre/fimLivre: a
 *   ponta não encosta em outra parede (quina); aberturas: os vãos de porta e de janela no eixo.
 */
export function eixosDasParedes(opcao) {
  if (!validarOpcao(opcao)) return null;
  return opcao.pavimentos.map((pav) => {
    const paredes = pav.paredes.map((p, idx) => ({ idx, ret: retangulo(p), p })).filter((x) => x.ret);
    const dentro = (x, y, eu) => paredes.some((w) => w.idx !== eu && x > w.ret.x1 && x < w.ret.x2 && y > w.ret.y1 && y < w.ret.y2);
    const vaos = new Map();
    for (const d of [...(Array.isArray(pav.portas) ? pav.portas : []), ...(Array.isArray(pav.janelas) ? pav.janelas : [])]) {
      const r = d && typeof d === 'object' ? retangulo(d) : null;
      const idx = d && inteiro(d.parede);
      if (!r || idx === null) continue;
      if (!vaos.has(idx)) vaos.set(idx, []);
      vaos.get(idx).push(r);
    }
    return paredes.map((w) => {
      const r = w.ret;
      const horizontal = w.p.orientacao === 'h' || (w.p.orientacao !== 'v' && r.x2 - r.x1 >= r.y2 - r.y1);
      const [a1, a2] = horizontal ? [r.x1, r.x2] : [r.y1, r.y2];
      const [t1, t2] = horizontal ? [r.y1, r.y2] : [r.x1, r.x2];
      const meio = (t1 + t2) / 2;
      const encosta = (v) => (horizontal ? dentro(v, meio, w.idx) : dentro(meio, v, w.idx));
      const aberturas = (vaos.get(w.idx) || [])
        .map((v) => (horizontal ? [v.x1, v.x2] : [v.y1, v.y2]))
        .map(([p, q]) => [entre(p, a1, a2), entre(q, a1, a2)])
        .filter(([p, q]) => q > p)
        .sort((x, y) => x[0] - y[0]);
      return {
        idx: w.idx, horizontal, externa: w.p.externa === true, a1, a2, t1, t2,
        inicioLivre: !encosta(a1 - 0.5), fimLivre: !encosta(a2 + 0.5), aberturas,
      };
    });
  });
}

// ───────────────────────── câmera ─────────────────────────

function arredondar(v, casas = 2) {
  const f = 10 ** casas;
  return Math.round(v * f) / f;
}

/**
 * Câmera ajustada: azimute de 0 a 360 (0 = da frente, da rua; 90 = do lado direito), inclinação de 10 a 90
 * (90 = por cima), zoom de 0,6 a 4, projeção 'perspectiva' (leve) ou 'isometrica'.
 * @param {{azimute?: number, inclinacao?: number, zoom?: number, projecao?: string}} [c]
 */
export function camera(c = {}) {
  const az = Number(c.azimute);
  const inc = Number(c.inclinacao);
  const zoom = Number(c.zoom);
  const L = LIMITES_DA_CAMERA;
  return {
    azimute: arredondar(((((Number.isFinite(az) ? az : CAMERA_INICIAL.azimute) % 360) + 360) % 360)),
    inclinacao: arredondar(entre(Number.isFinite(inc) ? inc : CAMERA_INICIAL.inclinacao, L.inclinacaoMinima, L.inclinacaoMaxima)),
    zoom: arredondar(entre(Number.isFinite(zoom) && zoom > 0 ? zoom : 1, L.zoomMinimo, L.zoomMaximo), 3),
    projecao: PROJECOES.includes(c.projecao) ? c.projecao : CAMERA_INICIAL.projecao,
  };
}

/** Gira em volta (graus no azimute) e inclina (graus na inclinação). */
export function girar(c, graus = 0, inclinar = 0) {
  const cam = camera(c);
  return camera({ ...cam, azimute: cam.azimute + (Number(graus) || 0), inclinacao: cam.inclinacao + (Number(inclinar) || 0) });
}

/** Aproxima (fator > 1) ou afasta (fator < 1), dentro dos limites. */
export function aproximar(c, fator = 1) {
  const cam = camera(c);
  const f = Number(fator);
  return camera({ ...cam, zoom: cam.zoom * (Number.isFinite(f) && f > 0 ? f : 1) });
}

/** Uma das vistas prontas (inicial, frente, lado, cima), guardando o zoom e a projeção. */
export function vista(nome, c = {}) {
  const v = Object.hasOwn(VISTAS, nome) ? VISTAS[nome] : VISTAS.inicial;
  const cam = camera(c);
  return camera({ ...cam, azimute: v.azimute, inclinacao: v.inclinacao });
}

// ───────────────────────── cena (projeção e ordem) ─────────────────────────

const DIRECAO_DO_LADO = Object.freeze({ '+x': [0, 1], '-x': [0, -1], '+y': [1, 1], '-y': [1, -1], '+z': [2, 1] });

/**
 * A luz de uma face com normal qualquer: a mistura das luzes dos lados, pelo quanto a face olha para cada um (a face
 * de baixo, que só aparece por dentro, fica com meia luz).
 * @param {number[]} normal [x, y, z]
 * @returns {number}
 */
export function luzDaNormal(normal) {
  const n = Array.isArray(normal) ? normal.map(Number) : [0, 0, 1];
  const t = Math.hypot(n[0], n[1], n[2]) || 1;
  const [x, y, z] = n.map((v) => v / t);
  const L = LUZ_POR_LADO;
  return arredondar(x * x * (x > 0 ? L['+x'] : L['-x']) + y * y * (y > 0 ? L['+y'] : L['-y']) + z * z * (z > 0 ? L['+z'] : 0.5), 3);
}

/** Pilha de prioridade pequena (a peça mais longe sai primeiro; empate: a de número menor). */
function pilha(antes) {
  const a = [];
  const subir = (i) => {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!antes(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  };
  const descer = (i) => {
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < a.length && antes(a[l], a[m])) m = l;
      if (r < a.length && antes(a[r], a[m])) m = r;
      if (m === i) break;
      [a[i], a[m]] = [a[m], a[i]];
      i = m;
    }
  };
  return {
    get tamanho() { return a.length; },
    por(v) { a.push(v); subir(a.length - 1); },
    tirar() {
      const topo = a[0];
      const ultimo = a.pop();
      if (a.length) { a[0] = ultimo; descer(0); }
      return topo;
    },
  };
}

/**
 * Quem vem antes no desenho, pelo plano que separa as duas caixas: -1 (a antes de b), 1 (b antes de a) ou 0 (uma não
 * cobre a outra, ou não dá para dizer pelo plano).
 */
function ordemPeloPlano(a, b, olho, direcao) {
  const ca = a.caixa;
  const cb = b.caixa;
  const eixos = [['x1', 'x2'], ['y1', 'y2'], ['z1', 'z2']];
  let voto = null;
  let separadas = false;
  for (let e = 0; e < 3; e += 1) {
    const [mn, mx] = eixos[e];
    let v;
    // duas peças chatas no mesmo plano (pisos lado a lado) não se cobrem
    if (ca[mx] <= cb[mn] + 1e-6 && cb[mx] <= ca[mn] + 1e-6) return 0;
    if (ca[mx] <= cb[mn] + 1e-6) {
      // a fica do lado de menor coordenada
      if (olho) v = olho[e] >= cb[mn] ? -1 : (olho[e] <= ca[mx] ? 1 : 0);
      else v = direcao[e] > 1e-9 ? -1 : (direcao[e] < -1e-9 ? 1 : 0);
    } else if (cb[mx] <= ca[mn] + 1e-6) {
      if (olho) v = olho[e] >= ca[mn] ? 1 : (olho[e] <= cb[mx] ? -1 : 0);
      else v = direcao[e] > 1e-9 ? 1 : (direcao[e] < -1e-9 ? -1 : 0);
    } else continue;
    separadas = true;
    if (v === 0) return 0;
    if (voto === null) voto = v;
    else if (voto !== v) return 0;
  }
  if (!separadas) {
    // a telha (nível maior) fica por cima do que está embaixo dela
    if (a.nivel !== b.nivel) return a.nivel < b.nivel ? -1 : 1;
    return b.profundidade > a.profundidade ? 1 : (a.profundidade > b.profundidade ? -1 : (a.i < b.i ? -1 : 1));
  }
  return voto;
}

/**
 * Projeta a maquete na tela e põe as faces na ordem de desenho (algoritmo do pintor).
 * @param {object} m maquete(...)
 * @param {object} cam camera(...)
 * @param {{largura: number, altura: number, margem?: number}} tela em pixels
 * @returns {{faces: object[], rotulos: object[], ordem: string[], escala: number, largura: number, altura: number}}
 *   faces: [{peca, tipo, material, cor, contorno, lado, luz, pontos: [[x, y] × 4]}] na ordem de desenho;
 *   rotulos: [{texto, area, x, y}] (na tela; ordem: maior área primeiro)
 */
export function cena(m, cam, tela = {}) {
  const c = camera(cam);
  const w = Math.max(1, Number(tela.largura) || 1);
  const h = Math.max(1, Number(tela.altura) || 1);
  const margem = Math.max(0, Math.min(Number(tela.margem ?? 16) || 0, Math.min(w, h) / 4));
  const vazio = { faces: [], rotulos: [], ordem: [], escala: 0, largura: w, altura: h };
  if (!m || !Array.isArray(m.pecas) || !m.pecas.length) return vazio;

  const bx = m.caixa;
  const C = [(bx.x1 + bx.x2) / 2, (bx.y1 + bx.y2) / 2, (bx.z1 + bx.z2) / 2];
  const Rh = Math.hypot(bx.x2 - bx.x1, bx.y2 - bx.y1) / 2;
  const H = bx.z2 - bx.z1;
  const raio = Math.hypot(Rh, H / 2) || 1;
  const th = (c.azimute * Math.PI) / 180;
  const ph = (c.inclinacao * Math.PI) / 180;
  const sT = Math.sin(th);
  const cT = Math.cos(th);
  const sP = Math.sin(ph);
  const cP = Math.abs(Math.cos(ph)) < 1e-12 ? 0 : Math.cos(ph);
  const d = [sT * cP, cT * cP, sP];
  const r = [cT, -sT, 0];
  const u = [-sT * sP, -cT * sP, cP];
  const perspectiva = c.projecao === 'perspectiva';
  const D = DISTANCIA_DA_PERSPECTIVA * raio;
  const olho = perspectiva ? [C[0] + D * d[0], C[1] + D * d[1], C[2] + D * d[2]] : null;
  // Escala: a mesma em qualquer giro (o cilindro em volta da maquete cabe na tela); na perspectiva, o que fica perto
  // cresce, e a escala diminui só o que for preciso para os cantos da caixa caberem.
  const altoNaTela = 2 * Rh * sP + H * cP || 1;
  const meiaLargura = w / 2 - margem;
  const meiaAltura = h / 2 - margem;
  let s = Math.min(meiaLargura / (Rh || 1), (2 * meiaAltura) / altoNaTela);
  if (perspectiva) {
    for (const x of [bx.x1, bx.x2]) {
      for (const y of [bx.y1, bx.y2]) {
        for (const z of [bx.z1, bx.z2]) {
          const v = [x - C[0], y - C[1], z - C[2]];
          const k = D / (D - (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]));
          const xc = Math.abs((v[0] * r[0] + v[1] * r[1]) * k);
          const yc = Math.abs((v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) * k);
          if (xc > 0) s = Math.min(s, meiaLargura / xc);
          if (yc > 0) s = Math.min(s, meiaAltura / yc);
        }
      }
    }
  }
  s *= c.zoom;
  const cx = w / 2;
  const cy = h / 2;

  const projetar = (P) => {
    const vx = P[0] - C[0];
    const vy = P[1] - C[1];
    const vz = P[2] - C[2];
    const xc = vx * r[0] + vy * r[1];
    const yc = vx * u[0] + vy * u[1] + vz * u[2];
    const fundo = D - (vx * d[0] + vy * d[1] + vz * d[2]);
    const k = perspectiva ? D / fundo : 1;
    return [cx + s * xc * k, cy - s * yc * k];
  };
  const aparece = (f) => {
    if (f.normal) {
      const n = f.normal;
      if (perspectiva) {
        const p = f.pontos[0];
        return n[0] * (olho[0] - p[0]) + n[1] * (olho[1] - p[1]) + n[2] * (olho[2] - p[2]) > 1e-6;
      }
      return n[0] * d[0] + n[1] * d[1] + n[2] * d[2] > 1e-9;
    }
    const [eixo, sinal] = DIRECAO_DO_LADO[f.lado];
    if (perspectiva) {
      const valor = f.pontos[0][eixo];
      return sinal > 0 ? olho[eixo] > valor + 1e-6 : olho[eixo] < valor - 1e-6;
    }
    return sinal * d[eixo] > 1e-9;
  };

  const vivas = [];
  for (const p of m.pecas) {
    const faces = [];
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const f of p.faces) {
      if (!aparece(f)) continue;
      const pts = f.pontos.map(projetar);
      // área na tela (sapato): face de lado, quase de perfil, sai
      let area = 0;
      for (let i = 0; i < pts.length; i += 1) {
        const [ax, ay] = pts[i];
        const [bx2, by2] = pts[(i + 1) % pts.length];
        area += ax * by2 - bx2 * ay;
      }
      if (Math.abs(area) / 2 < 0.01) continue;
      for (const [px, py] of pts) {
        if (px < x1) x1 = px;
        if (px > x2) x2 = px;
        if (py < y1) y1 = py;
        if (py > y2) y2 = py;
      }
      faces.push({ f, pts });
    }
    if (!faces.length) continue;
    const pc = p.caixa;
    const centro = [(pc.x1 + pc.x2) / 2, (pc.y1 + pc.y2) / 2, (pc.z1 + pc.z2) / 2];
    const profundidade = -((centro[0] - C[0]) * d[0] + (centro[1] - C[1]) * d[1] + (centro[2] - C[2]) * d[2]);
    vivas.push({ i: p.i, p, caixa: pc, faces, x1, y1, x2, y2, profundidade, nivel: Number(p.nivel) || 0, depois: [], falta: 0 });
  }

  // arestas: quem cobre quem, só entre peças cujas sombras na tela se cruzam
  const n = vivas.length;
  const porX = vivas.map((_, i) => i).sort((a, b) => vivas[a].x1 - vivas[b].x1 || a - b);
  for (let ii = 0; ii < n; ii += 1) {
    const a = vivas[porX[ii]];
    for (let jj = ii + 1; jj < n; jj += 1) {
      const b = vivas[porX[jj]];
      if (b.x1 >= a.x2 - 0.01) break;
      if (b.y1 >= a.y2 - 0.01 || a.y1 >= b.y2 - 0.01) continue;
      const o = ordemPeloPlano(a, b, olho, d);
      if (o < 0) { a.depois.push(b); b.falta += 1; }
      else if (o > 0) { b.depois.push(a); a.falta += 1; }
    }
  }

  // ordem: a mais longe primeiro entre as que estão livres; empate pelo número da peça
  const vemAntes = (a, b) => (a.profundidade !== b.profundidade ? a.profundidade > b.profundidade : a.i < b.i);
  const livres = pilha(vemAntes);
  for (const v of vivas) if (v.falta === 0) livres.por(v);
  const ordem = [];
  const feito = new Set();
  while (ordem.length < n) {
    let v = null;
    while (livres.tamanho) {
      const x = livres.tirar();
      if (!feito.has(x.i)) { v = x; break; }
    }
    if (!v) {
      // ciclo (raro): sai a que espera menos peças (no empate, a mais longe); a telha, que espera muitas, fica para depois
      for (const x of vivas) {
        if (feito.has(x.i)) continue;
        if (!v || x.falta < v.falta || (x.falta === v.falta && vemAntes(x, v))) v = x;
      }
    }
    feito.add(v.i);
    ordem.push(v);
    for (const b of v.depois) {
      b.falta -= 1;
      if (b.falta === 0 && !feito.has(b.i)) livres.por(b);
    }
  }

  const faces = [];
  for (const v of ordem) {
    for (const { f, pts } of v.faces) {
      faces.push({
        // a face pode ter o próprio material (o oitão, de parede, na mesma peça do telhado)
        peca: v.p.id, tipo: f.tipo || v.p.tipo, material: f.material || v.p.material, cor: f.cor !== undefined ? f.cor : v.p.cor, contorno: v.p.contorno,
        lado: f.lado, luz: f.normal ? luzDaNormal(f.normal) : LUZ_POR_LADO[f.lado], pontos: pts,
        ...(f.normal ? { deCima: f.normal[2] > 0.5 * Math.hypot(f.normal[0], f.normal[1], f.normal[2]) } : {}),
        ...(v.p.opacidade !== undefined && v.p.opacidade < 1 ? { opacidade: v.p.opacidade } : {}),
      });
    }
  }
  const rotulos = (m.rotulos || [])
    .map((rt, i) => ({ rt, i }))
    .sort((a, b) => (b.rt.area || 0) - (a.rt.area || 0) || a.i - b.i)
    .map(({ rt }) => {
      const [x, y] = projetar(rt.ponto);
      return { texto: rt.texto, area: rt.area, x, y };
    });
  return { faces, rotulos, ordem: ordem.map((v) => v.p.id), escala: s, largura: w, altura: h };
}

// ───────────────────────── cor ─────────────────────────

function lerCor(cor) {
  const t = String(cor ?? '').trim();
  let m = /^#([0-9a-f]{3})$/i.exec(t);
  if (m) return [...m[1]].map((x) => parseInt(x + x, 16)).concat(1);
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(t);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(m[2] ? parseInt(m[2], 16) / 255 : 1);
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(t);
  if (m) {
    let a = 1;
    if (m[4] !== undefined) a = m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return [Number(m[1]), Number(m[2]), Number(m[3]), Number.isFinite(a) ? a : 1];
  }
  return null;
}

/**
 * A cor com a luz da face (multiplica o vermelho, o verde e o azul pela luz, de 0 a 1). Cor que não se lê volta igual.
 * @param {string} cor '#rrggbb', '#rgb' ou 'rgb(r, g, b)'
 * @param {number} luz
 * @returns {string}
 */
export function corComLuz(cor, luz = 1) {
  const c = lerCor(cor);
  if (!c) return String(cor ?? '');
  const k = entre(Number.isFinite(Number(luz)) ? Number(luz) : 1, 0, 1.5);
  const [r, g, b] = c.slice(0, 3).map((v) => Math.round(entre(v * k, 0, 255)));
  return c[3] < 1 ? `rgba(${r}, ${g}, ${b}, ${arredondar(c[3], 3)})` : `rgb(${r}, ${g}, ${b})`;
}

/**
 * Uma cor a meio caminho entre duas (t = 0: a primeira; t = 1: a segunda). Serve para tirar o tom do tema.
 * @returns {string}
 */
export function misturarCores(a, b, t = 0.5) {
  const ca = lerCor(a);
  const cb = lerCor(b);
  if (!ca || !cb) return String(a ?? '');
  const k = entre(Number(t) || 0, 0, 1);
  const [r, g, bl] = [0, 1, 2].map((i) => Math.round(ca[i] + (cb[i] - ca[i]) * k));
  return `rgb(${r}, ${g}, ${bl})`;
}

/** Quantas faces de cada tipo de peça (para conferir e para a tela dizer o tamanho do desenho). */
export function contarFaces(m) {
  const conta = {};
  for (const p of (m && m.pecas) || []) conta[p.tipo] = (conta[p.tipo] || 0) + p.faces.length;
  return conta;
}
