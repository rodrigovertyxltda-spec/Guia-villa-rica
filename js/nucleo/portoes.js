// Modelos de portão (pedido do dono, 19/12/2026: "tiver como colocar até modelo de portões"): o catálogo de
// dados/portoes.json (o que é, onde serve, cuidados) e o desenho de cada tipo, feito aqui mesmo, em código.
//
// Os tipos são genéricos (basculante, de correr, de abrir, pivotante, social, gradil, chapa lambril, chapa com recorte,
// madeira, vidro com alumínio): sem marca, sem modelo de fabricante e sem preço. O desenho é do próprio app.
//
// O desenho do portão é um só para as duas telas: o catálogo (js/telas/portoes.js, com o muro, o chão e a seta de como
// abre) e o "Portão na foto" (a mesma figura vira a imagem que vai em perspectiva sobre a foto). Os vãos entre as
// barras, os recortes e o vidro ficam vazados ou meio transparentes: na foto aparece o que está atrás.
//
// Regra pura: monta texto de SVG a partir de ids e números conferidos (nada do arquivo entra no SVG). Roda no Node.

import { CORES, hexParaRgb, rgbParaHex } from './cor-parede.js';

/** Versão do formato de dados/portoes.json que este arquivo lê. */
export const VERSAO_DOS_PORTOES = 1;

/** O aviso do catálogo (vai na tela e é conferido no arquivo). */
export const AVISO_DOS_PORTOES = 'Tipos genéricos, para conversar com o serralheiro. Sem marca e sem preço.';

/**
 * Os tipos que o app sabe desenhar, na ordem do catálogo. `abre`: o jeito de abrir (a seta do catálogo);
 * `cor`: a cor de começo (id da paleta CORES_DO_PORTAO).
 */
export const MODELOS = Object.freeze([
  { id: 'basculante', abre: 'sobe', cor: 'grafite' },
  { id: 'de-correr', abre: 'corre', cor: 'preto' },
  { id: 'de-abrir', abre: 'duas-folhas', cor: 'branco' },
  { id: 'pivotante', abre: 'pivo', cor: 'madeira' },
  { id: 'social', abre: 'porta', cor: 'grafite' },
  { id: 'gradil', abre: 'corre', cor: 'preto' },
  { id: 'lambril', abre: 'corre', cor: 'branco' },
  { id: 'chapa-recortada', abre: 'duas-folhas', cor: 'ferrugem' },
  { id: 'madeira', abre: 'duas-folhas', cor: 'madeira' },
  { id: 'vidro-aluminio', abre: 'corre', cor: 'preto' },
].map((m) => Object.freeze(m)));

const IDS = new Set(MODELOS.map((m) => m.id));

/** O modelo pelo id (ou null). */
export function modeloDe(id) {
  return MODELOS.find((m) => m.id === id) || null;
}

/**
 * As cores do portão: as de serralheria (preto, madeira, ferrugem...) e as da paleta da "Cor da parede pela foto" que
 * servem em portão. Nomes comuns, sem marca nem código de catálogo.
 */
export const CORES_DO_PORTAO = Object.freeze([
  { id: 'preto', nome: 'Preto', hex: '#1F2023' },
  ...['grafite', 'cinza-escuro', 'cinza-claro', 'branco'].map((id) => CORES.find((c) => c.id === id)),
  { id: 'marrom-escuro', nome: 'Marrom-escuro', hex: '#4A3326' },
  { id: 'madeira', nome: 'Madeira', hex: '#8C5B35' },
  { id: 'madeira-clara', nome: 'Madeira clara', hex: '#BE8E5E' },
  { id: 'ferrugem', nome: 'Ferrugem', hex: '#8E4A2A' },
  ...['terracota', 'verde-oliva', 'azul-petroleo', 'areia'].map((id) => CORES.find((c) => c.id === id)),
].map((c) => Object.freeze({ id: c.id, nome: c.nome, hex: c.hex })));

/** A cor da paleta pelo id (ou null). */
export function corDoPortao(id) {
  return CORES_DO_PORTAO.find((c) => c.id === id) || null;
}

export { hexParaRgb, rgbParaHex };

// ───────────────────────── o arquivo ─────────────────────────

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HTML_OU_SITE = /[<>]|https?:|www\./i;
const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const ehTexto = (v, maximo) => typeof v === 'string' && v.trim() !== '' && v.length <= maximo;

/** Os problemas de um portão do arquivo (lista vazia: está bom). */
function problemasDoPortao(p) {
  if (!ehObjeto(p)) return ['portão que não é objeto'];
  const e = [];
  if (typeof p.id !== 'string' || !ID.test(p.id)) e.push(`id "${String(p.id)}" fora do formato`);
  else if (!IDS.has(p.id)) e.push(`id "${p.id}" sem desenho no app`);
  if (!Number.isInteger(p.ordem) || p.ordem < 1) e.push('ordem fora do formato');
  if (!ehTexto(p.nome, 50)) e.push('nome vazio ou grande demais');
  if (!ehTexto(p.oQueE, 260)) e.push('"oQueE" vazio ou grande demais');
  if (!ehTexto(p.ondeServe, 260)) e.push('"ondeServe" vazio ou grande demais');
  if (!Array.isArray(p.cuidados) || !p.cuidados.length || p.cuidados.length > 6 || !p.cuidados.every((c) => ehTexto(c, 220))) e.push('cuidados fora do formato');
  for (const t of [p.nome, p.oQueE, p.ondeServe, ...(Array.isArray(p.cuidados) ? p.cuidados : [])]) {
    if (typeof t === 'string' && HTML_OU_SITE.test(t)) e.push(`"${String(p.id)}": sinal de HTML ou endereço de site`);
  }
  return e;
}

/**
 * Confere dados/portoes.json inteiro.
 * @returns {{ok: boolean, erros: string[]}}
 */
export function validarPortoes(arquivo) {
  if (!ehObjeto(arquivo)) return { ok: false, erros: ['o arquivo não é um objeto'] };
  const erros = [];
  if (arquivo.versao !== VERSAO_DOS_PORTOES) erros.push(`versão ${String(arquivo.versao)} (esperada ${VERSAO_DOS_PORTOES})`);
  if (arquivo.aviso !== AVISO_DOS_PORTOES) erros.push('aviso diferente do esperado');
  if (!Array.isArray(arquivo.cuidadosGerais) || !arquivo.cuidadosGerais.every((c) => ehTexto(c, 260) && !HTML_OU_SITE.test(c))) erros.push('cuidados gerais fora do formato');
  if (!Array.isArray(arquivo.portoes) || !arquivo.portoes.length) erros.push('sem portões');
  else {
    const ids = new Set();
    arquivo.portoes.forEach((p, i) => {
      for (const problema of problemasDoPortao(p)) erros.push(`portão ${i + 1}: ${problema}`);
      if (ehObjeto(p) && typeof p.id === 'string') {
        if (ids.has(p.id)) erros.push(`id "${p.id}" repetido`);
        ids.add(p.id);
      }
    });
  }
  return { ok: erros.length === 0, erros };
}

/**
 * O catálogo pronto para a tela: portão com problema fica de fora (não derruba a tela). Tudo congelado, na ordem.
 * @returns {{portoes: ReadonlyArray<object>, cuidadosGerais: ReadonlyArray<string>}}
 */
export function lerPortoes(arquivo) {
  const a = ehObjeto(arquivo) ? arquivo : {};
  const portoes = [];
  const ids = new Set();
  for (const p of Array.isArray(a.portoes) ? a.portoes : []) {
    if (problemasDoPortao(p).length || ids.has(p.id)) continue;
    ids.add(p.id);
    portoes.push(Object.freeze({
      id: p.id,
      ordem: p.ordem,
      nome: p.nome,
      oQueE: p.oQueE,
      ondeServe: p.ondeServe,
      cuidados: Object.freeze([...p.cuidados]),
      abre: modeloDe(p.id).abre,
      cor: modeloDe(p.id).cor,
    }));
  }
  portoes.sort((x, y) => x.ordem - y.ordem);
  const gerais = Array.isArray(a.cuidadosGerais) ? a.cuidadosGerais.filter((c) => ehTexto(c, 260) && !HTML_OU_SITE.test(c)) : [];
  return Object.freeze({ portoes: Object.freeze(portoes), cuidadosGerais: Object.freeze(gerais) });
}

/** O portão do catálogo pelo id (ou null). */
export function portaoDe(id, catalogo) {
  return ((catalogo && catalogo.portoes) || []).find((p) => p.id === id) || null;
}

// ───────────────────────── cor ─────────────────────────

/** Mistura a cor com preto (fator < 0) ou branco (fator > 0). fator de −1 a 1. */
export function sombrear(hex, fator) {
  const c = hexParaRgb(hex) || { r: 128, g: 128, b: 128 };
  const alvo = fator < 0 ? 0 : 255;
  const k = Math.min(1, Math.abs(fator));
  return rgbParaHex({ r: c.r + (alvo - c.r) * k, g: c.g + (alvo - c.g) * k, b: c.b + (alvo - c.b) * k });
}

/** A cor é escura? (luz percebida abaixo da metade) */
export function corEscura(hex) {
  const c = hexParaRgb(hex) || { r: 128, g: 128, b: 128 };
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b < 110;
}

// O jogo de cores de um portão: a chapa, a dobra mais escura, a mais clara, o traço do contorno e a ferragem.
function tons(hex) {
  const base = hexParaRgb(hex) ? rgbParaHex(hexParaRgb(hex)) : '#3D4043';
  const escura = corEscura(base);
  return {
    base,
    sombra: sombrear(base, escura ? -0.35 : -0.22),
    luz: sombrear(base, escura ? 0.16 : 0.3),
    traco: escura ? sombrear(base, -0.55) : sombrear(base, -0.45),
    ferragem: escura ? '#8A8D91' : '#3A3C40',
  };
}

// ───────────────────────── o desenho ─────────────────────────

const n = (v) => String(Math.round(v * 100) / 100);
const ret = (x, y, w, h, fill, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, w))}" height="${n(Math.max(0, h))}" fill="${fill}"${extra}/>`;
const linha = (x1, y1, x2, y2, cor, w = 1) => `<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" stroke="${cor}" stroke-width="${n(w)}" fill="none"/>`;
const contorno = (x, y, w, h, cor, sw = 1.2) => ret(x, y, w, h, 'none', ` stroke="${cor}" stroke-width="${n(sw)}"`);

// Barras verticais de largura `b`, com vão `v` entre elas, dentro de [x1, x2] × [y1, y2] (o vão fica vazado).
function barras(x1, x2, y1, y2, b, v, t) {
  const largura = x2 - x1;
  const quantas = Math.max(1, Math.round((largura + v) / (b + v)));
  const vao = quantas > 1 ? (largura - quantas * b) / (quantas - 1) : 0;
  let s = '';
  for (let i = 0; i < quantas; i++) {
    const x = quantas > 1 ? x1 + i * (b + vao) : x1 + (largura - b) / 2;
    s += ret(x, y1, b, y2 - y1, t.base);
    s += ret(x, y1, b * 0.32, y2 - y1, t.luz);
    s += ret(x + b * 0.72, y1, b * 0.28, y2 - y1, t.sombra);
  }
  return s;
}

// Chapa dobrada (lambril): faixas de largura `p`, na horizontal ou na vertical, com a dobra clara e a escura.
function lambril(x, y, w, h, p, horizontal, t) {
  let s = ret(x, y, w, h, t.base);
  if (horizontal) {
    for (let yy = y; yy < y + h - 0.5; yy += p) {
      const a = Math.min(p, y + h - yy);
      s += ret(x, yy, w, a * 0.2, t.luz) + ret(x, yy + a * 0.72, w, a * 0.28, t.sombra);
    }
  } else {
    for (let xx = x; xx < x + w - 0.5; xx += p) {
      const a = Math.min(p, x + w - xx);
      s += ret(xx, y, a * 0.2, h, t.luz) + ret(xx + a * 0.72, y, a * 0.28, h, t.sombra);
    }
  }
  return s;
}

// Quadro (moldura de tubo) em volta de [x, y, w, h], com espessura q.
function quadro(x, y, w, h, q, t) {
  return ret(x, y, w, q, t.base) + ret(x, y + h - q, w, q, t.base) + ret(x, y, q, h, t.base) + ret(x + w - q, y, q, h, t.base)
    + ret(x, y, w, q * 0.35, t.luz) + ret(x, y + h - q * 0.3, w, q * 0.3, t.sombra)
    + contorno(x, y, w, h, t.traco, 1.1) + contorno(x + q, y + q, w - 2 * q, h - 2 * q, t.traco, 0.8);
}

function fechadura(x, y, t) {
  return ret(x - 2.5, y - 7, 5, 14, t.ferragem, ` rx="1.2"`) + ret(x - 5, y - 1.3, 10, 2.6, t.ferragem, ` rx="1.2"`);
}

function dobradica(x, y, t) {
  return ret(x - 2, y, 4, 12, t.ferragem, ` rx="1"`);
}

// Madeira em tábuas verticais: cada tábua um pouco diferente (sempre a mesma, para o desenho não mudar).
function tabuas(x, y, w, h, p, t) {
  let s = '';
  let i = 0;
  for (let xx = x; xx < x + w - 0.5; xx += p, i++) {
    const a = Math.min(p, x + w - xx);
    const variacao = [0, 0.08, -0.06, 0.04, -0.1, 0.05][i % 6];
    const cor = sombrear(t.base, variacao);
    s += ret(xx, y, a, h, cor);
    // os veios: duas linhas finas e tortas
    const v1 = xx + a * 0.35;
    const v2 = xx + a * 0.68;
    s += `<path d="M${n(v1)} ${n(y + 2)}C${n(v1 + 1.5)} ${n(y + h * 0.3)} ${n(v1 - 1.5)} ${n(y + h * 0.6)} ${n(v1 + 0.6)} ${n(y + h - 2)}" stroke="${sombrear(cor, -0.18)}" stroke-width="0.7" fill="none"/>`;
    s += `<path d="M${n(v2)} ${n(y + 2)}C${n(v2 - 1)} ${n(y + h * 0.4)} ${n(v2 + 1.2)} ${n(y + h * 0.7)} ${n(v2)} ${n(y + h - 2)}" stroke="${sombrear(cor, -0.12)}" stroke-width="0.6" fill="none"/>`;
    s += linha(xx, y, xx, y + h, sombrear(t.base, -0.4), 0.9);
  }
  return s;
}

const DESENHISTAS = {
  basculante(W, H, t) {
    const q = 7;
    return lambril(q, q, W - 2 * q, H - 2 * q, 11, true, t) + quadro(0, 0, W, H, q, t)
      + ret(W / 2 - 14, H - q - 10, 28, 4, t.ferragem, ' rx="2"');
  },
  'de-correr'(W, H, t) {
    const q = 7;
    const faixa = H * 0.16;
    return barras(q, W - q, q + faixa, H - q, 6, 6, t)
      + lambril(q, q, W - 2 * q, faixa, 8, true, t)
      + ret(q, q + faixa - 1, W - 2 * q, 4, t.base) + linha(q, q + faixa + 3, W - q, q + faixa + 3, t.traco, 0.8)
      + quadro(0, 0, W, H, q, t)
      + `<circle cx="${n(W * 0.12)}" cy="${n(H - 3)}" r="4" fill="${t.ferragem}"/><circle cx="${n(W * 0.88)}" cy="${n(H - 3)}" r="4" fill="${t.ferragem}"/>`
      + fechadura(W - q - 8, H * 0.52, t);
  },
  'de-abrir'(W, H, t) {
    const q = 6;
    const meio = W / 2;
    const folha = (x) => {
      const w = meio - 1;
      const corte = H * 0.5;
      return lambril(x + q, corte, w - 2 * q, H - corte - q, 9, true, t)
        + barras(x + q, x + w - q, q, corte, 5, 7, t)
        + ret(x + q, corte - 3, w - 2 * q, 5, t.base) + linha(x + q, corte + 2, x + w - q, corte + 2, t.traco, 0.8)
        + quadro(x, 0, w, H, q, t);
    };
    return folha(0) + folha(meio + 1)
      + dobradica(2, H * 0.12, t) + dobradica(2, H * 0.8, t) + dobradica(W - 2, H * 0.12, t) + dobradica(W - 2, H * 0.8, t)
      + fechadura(meio - 8, H * 0.52, t);
  },
  pivotante(W, H, t) {
    const q = 5;
    const ripa = 13;
    let s = '';
    for (let y = q; y < H - q - 1; y += ripa + 3) {
      const h = Math.min(ripa, H - q - y);
      s += ret(q, y, W - 2 * q, h, t.base) + ret(q, y, W - 2 * q, h * 0.25, t.luz) + ret(q, y + h * 0.75, W - 2 * q, h * 0.25, t.sombra);
    }
    // o eixo (pivô) fora do meio e o puxador comprido
    return s + quadro(0, 0, W, H, q, t)
      + ret(W - q - 16, H * 0.28, 6, H * 0.44, t.ferragem, ' rx="3"')
      + `<circle cx="${n(W * 0.22)}" cy="${n(H - 3)}" r="3.2" fill="${t.ferragem}"/><circle cx="${n(W * 0.22)}" cy="3" r="3.2" fill="${t.ferragem}"/>`;
  },
  social(W, H, t) {
    const q = 6;
    const corte = H * 0.45;
    return barras(q, W - q, q, corte, 5, 8, t)
      + lambril(q, corte, W - 2 * q, H - corte - q, 9, true, t)
      + ret(q, corte - 3, W - 2 * q, 5, t.base) + linha(q, corte + 2, W - q, corte + 2, t.traco, 0.8)
      + quadro(0, 0, W, H, q, t)
      + dobradica(2, H * 0.14, t) + dobradica(2, H * 0.78, t)
      + fechadura(W - q - 9, H * 0.5, t);
  },
  gradil(W, H, t) {
    const q = 6;
    let s = barras(q, W - q, q, H - q, 4, 11, t);
    // duas travessas no meio e as pontas de cima
    for (const y of [H * 0.33, H * 0.7]) s += ret(q, y, W - 2 * q, 4.5, t.base) + linha(q, y + 4.5, W - q, y + 4.5, t.traco, 0.7);
    return s + quadro(0, 0, W, H, q, t);
  },
  lambril(W, H, t) {
    const q = 7;
    return lambril(q, q, W - 2 * q, H - 2 * q, 10, false, t) + quadro(0, 0, W, H, q, t)
      + ret(q, H * 0.5 - 2, W - 2 * q, 4, t.base) + linha(q, H * 0.5 + 2, W - q, H * 0.5 + 2, t.traco, 0.7)
      + fechadura(W - q - 8, H * 0.5, t);
  },
  'chapa-recortada'(W, H, t) {
    const q = 7;
    // A chapa inteira com os recortes vazados (regra par-ímpar): fendas em pé, em fileiras desencontradas.
    let caminho = `M${q} ${q}H${n(W - q)}V${n(H - q)}H${q}Z`;
    const fw = 7;
    const fh = 26;
    const passoX = 18;
    const passoY = 34;
    const x0 = q + 10;
    const x1 = W - q - 10;
    for (let linhaY = 0, y = q + 10; y + fh <= H - q - 8; y += passoY, linhaY++) {
      const desloca = linhaY % 2 ? passoX / 2 : 0;
      for (let x = x0 + desloca; x + fw <= x1; x += passoX) caminho += `M${n(x)} ${n(y)}h${fw}v${fh}h${-fw}Z`;
    }
    return `<path d="${caminho}" fill="${t.base}" fill-rule="evenodd" stroke="${t.sombra}" stroke-width="0.8"/>` + quadro(0, 0, W, H, q, t);
  },
  madeira(W, H, t) {
    const q = 4;
    const meio = W / 2;
    const folha = (x) => tabuas(x + q, q, meio - 1 - 2 * q, H - 2 * q, 15, t)
      + quadro(x, 0, meio - 1, H, q, { ...t, base: sombrear(t.base, -0.25), luz: sombrear(t.base, -0.1), sombra: sombrear(t.base, -0.45) });
    return folha(0) + folha(meio + 1)
      + dobradica(2, H * 0.14, t) + dobradica(2, H * 0.78, t) + dobradica(W - 2, H * 0.14, t) + dobradica(W - 2, H * 0.78, t)
      + fechadura(meio - 8, H * 0.5, { ...t, ferragem: '#2E2F33' });
  },
  'vidro-aluminio'(W, H, t) {
    const q = 6;
    const vidro = '#BFD6E2';
    const colunas = Math.max(2, Math.round(W / 110));
    const largura = (W - 2 * q) / colunas;
    let s = '';
    for (let i = 0; i < colunas; i++) {
      const x = q + i * largura;
      s += ret(x, q, largura, H - 2 * q, vidro, ' fill-opacity="0.42"');
      // o reflexo do vidro, em diagonal
      s += `<path d="M${n(x + largura * 0.2)} ${n(q)}L${n(x + largura * 0.42)} ${n(q)}L${n(x + largura * 0.08)} ${n(H * 0.55)}L${n(x)} ${n(H * 0.55)}L${n(x)} ${n(q + H * 0.12)}Z" fill="#FFFFFF" fill-opacity="0.32"/>`;
      if (i > 0) s += ret(x - 2.5, q, 5, H - 2 * q, t.base) + linha(x + 2.5, q, x + 2.5, H - q, t.traco, 0.6);
    }
    s += ret(q, H * 0.62, W - 2 * q, 6, t.base) + linha(q, H * 0.62 + 6, W - q, H * 0.62 + 6, t.traco, 0.6);
    return s + quadro(0, 0, W, H, q, t) + ret(W - q - 9, H * 0.4, 4, H * 0.2, t.ferragem, ' rx="2"');
  },
};

/** Altura do desenho do portão, em unidades do desenho (perto de centímetros: as barras e as dobras têm o tamanho de verdade). */
export const ALTURA_DO_DESENHO = 210;

/**
 * O portão desenhado em [0, largura] × [0, altura] (sem a tag <svg>): só o portão, sem muro nem chão.
 * @param {string} id um dos MODELOS
 * @param {{largura?: number, altura?: number, cor?: string}} [o] cor: '#RRGGBB' (de começo, a do modelo)
 * @returns {string} '' para id desconhecido
 */
export function desenhoDoPortao(id, o = {}) {
  const modelo = modeloDe(id);
  if (!modelo) return '';
  const altura = numeroBom(o.altura, ALTURA_DO_DESENHO);
  const largura = numeroBom(o.largura, ALTURA_DO_DESENHO * 1.45);
  const cor = hexParaRgb(o.cor) ? o.cor : corDoPortao(modelo.cor).hex;
  return DESENHISTAS[id](largura, altura, tons(cor));
}

function numeroBom(v, padrao) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 20 && v <= 5000 ? v : padrao;
}

/**
 * O portão sozinho num SVG completo (para virar imagem: o "Portão na foto"). Fundo transparente.
 * @param {string} id
 * @param {{largura?: number, altura?: number, cor?: string, pixelsLargura?: number, pixelsAltura?: number}} [o]
 */
export function svgDoPortao(id, o = {}) {
  const altura = numeroBom(o.altura, ALTURA_DO_DESENHO);
  const largura = numeroBom(o.largura, ALTURA_DO_DESENHO * 1.45);
  const pw = Math.round(numeroBom(o.pixelsLargura, largura));
  const ph = Math.round(numeroBom(o.pixelsAltura, altura));
  const corpo = desenhoDoPortao(id, { ...o, largura, altura });
  if (!corpo) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(largura)} ${n(altura)}" width="${pw}" height="${ph}" preserveAspectRatio="none">${corpo}</svg>`;
}

// ───────────────────────── a cena do catálogo ─────────────────────────

// As cores da cena seguem as dos desenhos de estilo (img/estilos/*.svg): variável --fx-* ou o tema (light-dark).
const FX = {
  traco: 'var(--fx-traco, light-dark(var(--texto, #23262F), var(--fundo, #0A0D1C)))',
  muro: 'var(--fx-parede, light-dark(#EFEAE1, #CFC8BB))',
  pilar: 'var(--fx-parede2, light-dark(#D9D2C6, #B9B2A6))',
  chao: 'var(--fx-chao, light-dark(#8C8579, #7E786D))',
  fundo: 'var(--fx-fundo, light-dark(#E4EEF2, #3A4552))',
  planta: 'var(--fx-planta, light-dark(#4E8A4A, #52884E))',
  seta: 'var(--fx-seta, var(--acao, #C2410C))',
};

function seta(tipo, x, y, w, h) {
  const s = `stroke="${FX.seta}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  const ponta = (px, py, ang) => {
    const a1 = ang + 2.6;
    const a2 = ang - 2.6;
    return `<path d="M${n(px + 7 * Math.cos(a1))} ${n(py + 7 * Math.sin(a1))}L${n(px)} ${n(py)}L${n(px + 7 * Math.cos(a2))} ${n(py + 7 * Math.sin(a2))}" ${s}/>`;
  };
  if (tipo === 'sobe') {
    const px = x + w + 10;
    return `<path d="M${n(px)} ${n(y + h * 0.75)}C${n(px + 16)} ${n(y + h * 0.5)} ${n(px + 16)} ${n(y + h * 0.15)} ${n(px + 2)} ${n(y - 6)}" ${s}/>${ponta(px + 2, y - 6, -2.1)}`;
  }
  if (tipo === 'corre') {
    const py = y - 10;
    return `<path d="M${n(x + w * 0.62)} ${n(py)}H${n(x + w * 0.1)}" ${s}/>${ponta(x + w * 0.1, py, Math.PI)}`;
  }
  if (tipo === 'duas-folhas') {
    const py = y + h + 2;
    return `<path d="M${n(x + w * 0.46)} ${n(py)}Q${n(x + w * 0.3)} ${n(py + 9)} ${n(x + w * 0.12)} ${n(py + 2)}" ${s}/>${ponta(x + w * 0.12, py + 2, Math.PI + 0.35)}`
      + `<path d="M${n(x + w * 0.54)} ${n(py)}Q${n(x + w * 0.7)} ${n(py + 9)} ${n(x + w * 0.88)} ${n(py + 2)}" ${s}/>${ponta(x + w * 0.88, py + 2, -0.35)}`;
  }
  if (tipo === 'pivo') {
    // gira em volta do eixo (fora do meio): a seta faz a volta por cima
    const cx = x + w * 0.22;
    return `<path d="M${n(cx + 46)} ${n(y - 5)}Q${n(cx + 10)} ${n(y - 26)} ${n(cx - 22)} ${n(y - 9)}" ${s}/>${ponta(cx - 22, y - 9, Math.PI - 0.5)}`
      + `<path d="M${n(cx)} ${n(y - 3)}V${n(y + 6)}" stroke="${FX.seta}" stroke-width="2" stroke-dasharray="2 2"/>`;
  }
  if (tipo === 'porta') {
    const py = y + h + 2;
    return `<path d="M${n(x + w * 0.92)} ${n(py)}Q${n(x + w * 0.6)} ${n(py + 9)} ${n(x + w * 0.12)} ${n(py + 2)}" ${s}/>${ponta(x + w * 0.12, py + 2, Math.PI + 0.35)}`;
  }
  return '';
}

/**
 * O desenho do catálogo: o portão no muro, com o chão, os pilares, um pouco do quintal atrás e a seta de como abre.
 * viewBox 0 0 320 200. Vai direto no HTML (as cores da cena valem nos dois temas).
 * @param {string} id
 * @param {{cor?: string}} [o]
 * @returns {string} '' para id desconhecido
 */
export function cenaDoPortao(id, o = {}) {
  const modelo = modeloDe(id);
  if (!modelo) return '';
  const social = id === 'social';
  const chao = 184;
  const alto = social ? 136 : 132;
  const w = social ? 74 : 214;
  const x = social ? 170 : (320 - w) / 2;
  const y = chao - alto;
  const escala = alto / ALTURA_DO_DESENHO;
  const corpo = desenhoDoPortao(id, { largura: w / escala, altura: ALTURA_DO_DESENHO, cor: o.cor });
  const pilar = 18;
  const muroAlto = y + 26;
  let s = '';
  // o quintal atrás (aparece pelos vãos)
  s += `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(alto)}" fill="${FX.fundo}"/>`;
  // as plantas do quintal, só dentro do vão
  let moita = `M${n(x)} ${chao}`;
  for (let i = 0, px = x; px < x + w * 0.82; i++) {
    const r = [13, 17, 11, 15, 12][i % 5];
    moita += `L${n(px)} ${n(chao - 22)}a${r} ${r} 0 0 1 ${n(Math.min(2 * r, x + w - px))} 0`;
    px += Math.min(2 * r, x + w - px);
  }
  s += `<path d="${moita}V${chao}Z" fill="${FX.planta}"/>`;
  // o muro dos lados
  if (social) {
    s += `<rect x="20" y="${n(muroAlto)}" width="${n(x - pilar - 20)}" height="${n(chao - muroAlto)}" fill="${FX.muro}" stroke="${FX.traco}" stroke-width="2"/>`;
    s += `<rect x="${n(x + w + pilar)}" y="${n(muroAlto)}" width="${n(300 - x - w - pilar)}" height="${n(chao - muroAlto)}" fill="${FX.muro}" stroke="${FX.traco}" stroke-width="2"/>`;
  } else {
    s += `<rect x="4" y="${n(muroAlto)}" width="${n(x - pilar - 4)}" height="${n(chao - muroAlto)}" fill="${FX.muro}" stroke="${FX.traco}" stroke-width="2"/>`;
    s += `<rect x="${n(x + w + pilar)}" y="${n(muroAlto)}" width="${n(316 - x - w - pilar)}" height="${n(chao - muroAlto)}" fill="${FX.muro}" stroke="${FX.traco}" stroke-width="2"/>`;
  }
  // os pilares
  for (const px of [x - pilar, x + w]) {
    s += `<rect x="${n(px)}" y="${n(y - 8)}" width="${pilar}" height="${n(chao - y + 8)}" fill="${FX.pilar}" stroke="${FX.traco}" stroke-width="2"/>`;
    s += `<rect x="${n(px - 2)}" y="${n(y - 12)}" width="${pilar + 4}" height="5" fill="${FX.pilar}" stroke="${FX.traco}" stroke-width="2"/>`;
  }
  // o portão
  s += `<g transform="translate(${n(x)} ${n(y)}) scale(${n(escala)})">${corpo}</g>`;
  // o chão e a seta
  s += `<rect x="2" y="${chao}" width="316" height="6" rx="3" fill="${FX.chao}"/>`;
  s += seta(modelo.abre, x, y, w, alto);
  return s;
}

/** Só para conferir nos testes: os ids que o app sabe desenhar. */
export const IDS_DOS_MODELOS = Object.freeze([...IDS]);
