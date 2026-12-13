// Desenho da planta em SVG (Marco 5): o texto do SVG sai pronto para a tela (estudo, de graça) ou para a planta
// arquitetônica (cobrada à parte, uma vez por obra). Regra pura: só monta texto, sem DOM e sem relógio (a data chega
// por parâmetro).
//
// - Estudo: contorno dos cômodos com nome e área, portas e janelas leves, marca-d'água "ESTUDO", sem cotas.
// - Arquitetônica: paredes cheias, portas com o arco de abertura, janelas em linha dupla, cotas (total e por cômodo,
//   em metros: "3,45"), quadro de áreas, carimbo (título, data e escala chegam por parâmetro; o nome do app NUNCA vai
//   no desenho) e o aviso do dono. As duas marcam a FRENTE (a rua fica embaixo).
//
// Unidades do viewBox: centímetros (1 unidade = 1 cm da obra). Todo texto que vem de fora é escapado (& < > " ') e
// perde os caracteres de controle. Sem atributo style (a CSP do app é style-src 'self'): as cores vão em atributos
// e cada elemento tem uma classe (planta-...) para a tela trocar a cor pelo CSS se quiser.

import { AVISO_DA_PLANTA, REFERENCIAS, espelharOpcao, metros, textoDaArea } from './planta.js';
import { caixaNoFogo, pontoNoFogo, posicionarFogos, simboloDoFogo } from './churrasqueira-fogao.js';

/** Cores de cada tema (claro e escuro seguem as do app; impressão é preto no branco). */
export const TEMAS_DA_PLANTA = Object.freeze({
  claro: Object.freeze({ fundo: '#FFFFFF', papel: '#FFFFFF', linha: '#0B0E1E', parede: '#0B0E1E', texto: '#0B0E1E', texto2: '#4E5472', cota: '#4E5472', fina: '#666D96', janela: '#2F6BFF', marca: '#0B0E1E', opacidadeDoPiso: 0.35, piso: true }),
  escuro: Object.freeze({ fundo: '#0E1226', papel: '#0E1226', linha: '#EEF0FA', parede: '#EEF0FA', texto: '#EEF0FA', texto2: '#9096B4', cota: '#9096B4', fina: '#6C739C', janela: '#7FA5FF', marca: '#EEF0FA', opacidadeDoPiso: 0.18, piso: true }),
  impressao: Object.freeze({ fundo: '#FFFFFF', papel: '#FFFFFF', linha: '#000000', parede: '#000000', texto: '#000000', texto2: '#000000', cota: '#000000', fina: '#000000', janela: '#000000', marca: '#000000', opacidadeDoPiso: 0, piso: false }),
});

/** Escapa texto para SVG/XML: & < > " ' e tira os caracteres de controle. */
export function escaparSvg(texto) {
  return String(texto ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const n = (v) => {
  const x = Math.round(Number(v) * 10) / 10;
  return Number.isFinite(x) ? String(x) : '0';
};

/**
 * Linhas da escada no desenho (em cm da obra), para o SVG, o DXF e o PDF desenharem igual. Escada reta: os degraus.
 * Escada em "U": os degraus dos dois lances, a beira do patamar, a mureta do meio e a seta que sobe (sai do lado
 * da circulação, vai até o patamar e volta no outro lance).
 * @returns {{tipo: 'degrau'|'contorno'|'seta', x1: number, y1: number, x2: number, y2: number}[]}
 */
export function linhasDaEscada(e) {
  if (!e) return [];
  const N = Math.min(40, Math.max(2, Math.round(Number(e.degraus) || 16)));
  const porX = e.eixo === 'x';
  const L = Math.max(1, Number(porX ? e.largura : e.comprimento) || 1); // ao longo dos lances
  const W = Math.max(1, Number(porX ? e.comprimento : e.largura) || 1); // de um lance ao outro
  const u0 = Number(porX ? e.x : e.y) || 0;
  const v0 = Number(porX ? e.y : e.x) || 0;
  const r = (v) => Math.round(v * 10) / 10;
  const seg = (tipo, ua, va, ub, vb) => (porX
    ? { tipo, x1: r(u0 + ua), y1: r(v0 + va), x2: r(u0 + ub), y2: r(v0 + vb) }
    : { tipo, x1: r(v0 + va), y1: r(u0 + ua), x2: r(v0 + vb), y2: r(u0 + ub) });
  const linhas = [];
  if (e.forma !== 'U') {
    for (let i = 1; i < N; i += 1) linhas.push(seg('degrau', (L * i) / N, 0, (L * i) / N, W));
    return linhas;
  }
  const P = Math.min(Math.max(0, Number(e.patamar) || 0), L / 2);
  const lance = Math.min(Math.max(1, Number(e.lance) || W / 2), W / 2);
  const R = L - P;
  // d: distância a partir da saída (a ponta do lado da circulação); o patamar fica na outra ponta
  const U = (d) => (e.patamarNoFim === false ? L - d : d);
  const ladoA = [0, lance];
  const ladoB = [W - lance, W];
  const [v1, v2] = e.primeiroLance === 'b' ? [ladoB, ladoA] : [ladoA, ladoB];
  const N1 = Math.ceil(N / 2);
  const N2 = N - N1;
  for (let i = 1; i < N1 - 1; i += 1) linhas.push(seg('degrau', U((R * i) / (N1 - 1)), v1[0], U((R * i) / (N1 - 1)), v1[1]));
  for (let j = 1; j < N2; j += 1) linhas.push(seg('degrau', U((R * j) / N2), v2[0], U((R * j) / N2), v2[1]));
  linhas.push(seg('degrau', U(R), 0, U(R), W));
  if (W - 2 * lance > 1) {
    linhas.push(seg('contorno', U(0), lance, U(R), lance), seg('contorno', U(0), W - lance, U(R), W - lance));
  } else {
    linhas.push(seg('contorno', U(0), W / 2, U(R), W / 2));
  }
  const m1 = (v1[0] + v1[1]) / 2;
  const m2 = (v2[0] + v2[1]) / 2;
  const meio = R + P / 2;
  const ponta = Math.min(15, lance / 4);
  const lado = m2 > m1 ? 1 : -1;
  linhas.push(
    seg('seta', U(15), m1, U(meio), m1),
    seg('seta', U(meio), m1, U(meio), m2),
    seg('seta', U(meio), m2, U(15), m2),
    seg('seta', U(15), m2, U(15 + ponta), m2 - lado * ponta),
    seg('seta', U(15), m2, U(15 + ponta), m2 + lado * ponta),
  );
  return linhas;
}

function attrs(obj) {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${k}="${typeof v === 'number' ? n(v) : escaparSvg(v)}"`)
    .join(' ');
}

const el = (nome, a, conteudo) => (conteudo === undefined ? `<${nome} ${attrs(a)}/>` : `<${nome} ${attrs(a)}>${conteudo}</${nome}>`);

function texto(x, y, conteudo, { tamanho, cor, classe, ancora = 'middle', peso, girar, opacidade } = {}) {
  return el('text', {
    x, y, 'font-size': tamanho, fill: cor, class: classe, 'text-anchor': ancora, 'font-weight': peso,
    'dominant-baseline': 'middle', transform: girar ? `rotate(${girar} ${n(x)} ${n(y)})` : undefined, 'fill-opacity': opacidade,
  }, escaparSvg(conteudo));
}

/** Quebra um texto em linhas de até `largura` caracteres (sem cortar palavras quando dá). */
export function quebrarLinhas(conteudo, largura) {
  const palavras = String(conteudo ?? '').split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    if (!atual) atual = p;
    else if ((atual + ' ' + p).length <= largura) atual += ' ' + p;
    else {
      linhas.push(atual);
      atual = p;
    }
    while (atual.length > largura) {
      linhas.push(atual.slice(0, largura));
      atual = atual.slice(largura);
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

/**
 * Onde fica o texto do cômodo: no meio, a não ser que bata no giro de uma porta; aí desliza (na largura ou no
 * comprimento) para o lugar livre mais perto do meio, sem sair do cômodo. Sem lugar livre, fica no meio.
 */
function lugarDoTexto(c, centro, mx, my, giros) {
  const folga = 4;
  // o texto bate no giro quando entra no quarto de círculo da folha (dobradiça no centro, raio = largura da porta)
  const bate = (x, y) => giros.some((g) => {
    const x1 = Math.max(x - mx, g.x1);
    const x2 = Math.min(x + mx, g.x2);
    const y1 = Math.max(y - my, g.y1);
    const y2 = Math.min(y + my, g.y2);
    if (x1 >= x2 || y1 >= y2) return false;
    const px = Math.min(Math.max(g.hx, x1), x2);
    const py = Math.min(Math.max(g.hy, y1), y2);
    return Math.hypot(px - g.hx, py - g.hy) < g.r;
  });
  if (!giros.length || !bate(centro.x, centro.y)) return centro;
  const xMin = c.x + mx + folga;
  const xMax = c.x + c.largura - mx - folga;
  const yMin = c.y + my + folga;
  const yMax = c.y + c.comprimento - my - folga;
  // lugares para testar: o meio, as bordas de dentro do cômodo e logo depois de cada giro, nas duas direções
  const xs = [centro.x, xMin, xMax, ...giros.flatMap((g) => [g.x1 - mx - folga, g.x2 + mx + folga])].filter((x) => x >= xMin - 1e-9 && x <= xMax + 1e-9);
  const ys = [centro.y, yMin, yMax, ...giros.flatMap((g) => [g.y1 - my - folga, g.y2 + my + folga])].filter((y) => y >= yMin - 1e-9 && y <= yMax + 1e-9);
  const candidatos = xs.flatMap((x) => ys.map((y) => ({ x, y })));
  const livres = candidatos.filter((p) => !bate(p.x, p.y));
  if (!livres.length) return centro;
  livres.sort((a, b) => Math.hypot(a.x - centro.x, a.y - centro.y) - Math.hypot(b.x - centro.x, b.y - centro.y) || a.x - b.x || a.y - b.y);
  return livres[0];
}

/** Formas curtas dos nomes comuns, para o cômodo estreito (o banheiro da suíte não fica igual ao social). */
const NOMES_CURTOS = [
  [/^banheiro da su[ií]te/i, 'WC suíte'],
  [/^banheiro social/i, 'WC social'],
  [/^banheiro/i, 'WC'],
  [/^[áa]rea de servi[çc]o/i, 'A. serviço'],
  [/^circula[çc][ãa]o/i, 'Circ.'],
  [/^escrit[óo]rio/i, 'Escrit.'],
  [/^sala de estar/i, 'Estar'],
  [/^sala de jantar/i, 'Jantar'],
  [/^sala e cozinha/i, 'Sala/coz.'],
  [/^varanda gourmet/i, 'Gourmet'],
  [/^dep[óo]sito/i, 'Dep.'],
];

/** A forma curta do nome ("Banheiro da suíte 2" vira "WC suíte 2"); o nome fica como está quando não há. */
export function abreviarNome(nome) {
  const t = String(nome ?? '');
  for (const [de, para] of NOMES_CURTOS) if (de.test(t)) return t.replace(de, para);
  return t;
}

function cortar(conteudo, maximo) {
  const t = String(conteudo ?? '');
  return t.length <= maximo ? t : `${t.slice(0, Math.max(1, maximo - 1))}…`;
}

function escolherPavimento(opcao, qual) {
  const lista = opcao?.pavimentos || [];
  if (typeof qual === 'number' && lista[qual]) return { pav: lista[qual], indice: qual };
  if (typeof qual === 'string') {
    const k = lista.findIndex((p) => p.nome === qual);
    if (k >= 0) return { pav: lista[k], indice: k };
  }
  return { pav: lista[0], indice: 0 };
}

// trechos da parede sem as aberturas (para pintar a parede cheia)
function trechosCheios(parede, aberturas) {
  const h = parede.orientacao === 'h';
  const [a, b] = h ? [parede.x1, parede.x2] : [parede.y1, parede.y2];
  const furos = aberturas.map((o) => (h ? [o.x1, o.x2] : [o.y1, o.y2])).filter(([i, f]) => f > a && i < b).sort((p, q) => p[0] - q[0]);
  const saida = [];
  let cursor = a;
  for (const [i, f] of furos) {
    if (i > cursor) saida.push([cursor, i]);
    cursor = Math.max(cursor, f);
  }
  if (cursor < b) saida.push([cursor, b]);
  return saida.map(([i, f]) => (h ? { x1: i, y1: parede.y1, x2: f, y2: parede.y2 } : { x1: parede.x1, y1: i, x2: parede.x2, y2: f }));
}

/** Geometria da folha e do arco de uma porta (para o SVG e o DXF). null quando é vão ou portão. */
export function desenhoDaPorta(porta, comodos) {
  if (porta.tipo !== 'porta' || !porta.abreParaDentroDe) return null;
  const c = comodos.find((x) => x.id === porta.abreParaDentroDe);
  if (!c) return null;
  const w = porta.largura;
  if (porta.orientacao === 'h') {
    const acima = c.y + c.comprimento <= porta.y1;
    const yFace = acima ? porta.y1 : porta.y2;
    const sentido = acima ? -1 : 1;
    const xDob = porta.dobradica === 'fim' ? porta.x2 : porta.x1;
    const xLivre = porta.dobradica === 'fim' ? porta.x1 : porta.x2;
    return { dobradica: [xDob, yFace], ponta: [xDob, yFace + sentido * w], fechada: [xLivre, yFace], raio: w };
  }
  const esquerda = c.x + c.largura <= porta.x1;
  const xFace = esquerda ? porta.x1 : porta.x2;
  const sentido = esquerda ? -1 : 1;
  const yDob = porta.dobradica === 'fim' ? porta.y2 : porta.y1;
  const yLivre = porta.dobradica === 'fim' ? porta.y1 : porta.y2;
  return { dobradica: [xFace, yDob], ponta: [xFace + sentido * w, yDob], fechada: [xFace, yLivre], raio: w };
}

function arcoSvg(d, cor, classe, largura) {
  const [hx, hy] = d.dobradica;
  const [px, py] = d.ponta;
  const [fx, fy] = d.fechada;
  // sentido do arco: produto vetorial (ponta - dobradiça) x (fechada - dobradiça)
  const cruz = (px - hx) * (fy - hy) - (py - hy) * (fx - hx);
  const varredura = cruz > 0 ? 1 : 0;
  return el('line', { x1: hx, y1: hy, x2: px, y2: py, stroke: cor, 'stroke-width': largura * 1.6, class: classe })
    + el('path', { d: `M ${n(px)} ${n(py)} A ${n(d.raio)} ${n(d.raio)} 0 0 ${varredura} ${n(fx)} ${n(fy)}`, fill: 'none', stroke: cor, 'stroke-width': largura, 'stroke-dasharray': `${n(largura * 4)} ${n(largura * 3)}`, class: classe });
}

function cota(x1, y1, x2, y2, rotulo, { cor, tamanho, linha, classe = 'planta-cota' }) {
  const horizontal = y1 === y2;
  const t = tamanho * 0.35;
  const marca = (x, y) => el('line', { x1: x - t, y1: y + t, x2: x + t, y2: y - t, stroke: cor, 'stroke-width': linha * 1.4, class: classe });
  let s = el('line', { x1, y1, x2, y2, stroke: cor, 'stroke-width': linha, class: classe }) + marca(x1, y1) + marca(x2, y2);
  if (horizontal) s += texto((x1 + x2) / 2, y1 - tamanho * 0.7, rotulo, { tamanho, cor, classe });
  else s += texto(x1 - tamanho * 0.7, (y1 + y2) / 2, rotulo, { tamanho, cor, classe, girar: -90 });
  return s;
}

/**
 * Os avisos da opção que vão nos arquivos (PDF, PNG e DXF), em "Pontos a rever": só texto, sem repetir, até 6.
 * @param {object} opcao uma opção de gerarPlantas
 * @returns {string[]}
 */
export function pontosARever(opcao) {
  const lista = Array.isArray(opcao?.avisos) ? opcao.avisos : [];
  return [...new Set(lista.filter((a) => typeof a === 'string' && a.trim()).map((a) => a.replace(/\s+/g, ' ').trim()))].slice(0, 6);
}

function cadeia(pontos) {
  return [...new Set(pontos.map((v) => Math.round(v)))].sort((a, b) => a - b);
}

/**
 * Os símbolos da churrasqueira e do fogão a lenha (vista de cima) em SVG: o corpo de alvenaria, o miolo (braseiro ou
 * chapa), a chaminé com o "X" e a sigla (CH, FL). Serve à planta da tela e aos desenhos do estudo.
 * @param {object[]} postos peças de posicionarFogos
 * @param {{linha: string, texto: string, papel: string, fina: string}} cores
 * @param {number} fino espessura da linha fina
 * @param {number} f tamanho da letra
 */
export function svgDosFogos(postos, cores, fino, f) {
  let s = '';
  for (const fogo of postos || []) {
    let g = '';
    for (const p of simboloDoFogo(fogo)) {
      const traco = p.estilo === 'fina' ? fino : p.estilo === 'miolo' ? fino * 1.2 : fino * 1.8;
      if (p.forma === 'retangulo') {
        g += el('rect', {
          x: p.x1, y: p.y1, width: p.x2 - p.x1, height: p.y2 - p.y1,
          fill: p.estilo === 'corpo' || p.estilo === 'chamine' ? cores.papel : 'none', stroke: cores.linha, 'stroke-width': traco,
        });
      } else if (p.forma === 'circulo') {
        g += el('circle', { cx: p.x, cy: p.y, r: p.r, fill: p.estilo === 'chamine' ? cores.papel : 'none', stroke: cores.linha, 'stroke-width': traco });
      } else if (p.forma === 'linha') {
        const [[x1, y1], [x2, y2]] = p.pontos;
        g += el('line', { x1, y1, x2, y2, stroke: p.estilo === 'fina' ? cores.fina : cores.linha, 'stroke-width': traco });
      } else if (p.forma === 'texto') {
        // a sigla logo na frente da peça: na parede de lado, o texto (deitado) precisa de meia largura de folga
        const tam = Math.max(10, f * 0.75);
        const folga = fogo.eixo === 'y' ? 0.62 * tam * String(p.texto).length * 0.5 + 6 : tam * 0.6 + 4;
        const [tx, ty] = pontoNoFogo(fogo, fogo.largura / 2, fogo.fundo + folga);
        g += texto(tx, ty, p.texto, { tamanho: tam, cor: cores.texto, classe: 'planta-fogo-sigla', peso: 700 });
      }
    }
    s += el('g', { class: `planta-fogo planta-fogo-${fogo.tipo}`, 'data-fogo': fogo.tipo }, g);
  }
  return s;
}

/** A área que a peça ocupa (com a sigla), no formato dos giros de porta, para o nome do cômodo sair de cima. */
function areaDoFogo(fogo) {
  const c = caixaNoFogo(fogo, 0, fogo.largura, 0, fogo.fundo + 40);
  const hx = (c.x1 + c.x2) / 2;
  const hy = (c.y1 + c.y2) / 2;
  return { ...c, hx, hy, r: Math.hypot(c.x2 - c.x1, c.y2 - c.y1) / 2 + 1 };
}

/**
 * A planta de um pavimento em SVG.
 * @param {object} opcao uma opção de gerarPlantas
 * @param {{nivel?: 'estudo'|'arquitetonica', pavimento?: number|string, titulo?: string, data?: string,
 *   escalaTexto?: string, aviso?: string, tema?: 'claro'|'escuro'|'impressao', espelhar?: boolean,
 *   cores?: object}} [opcoes]
 * @returns {string} o texto do SVG (viewBox em cm)
 */
export function svgDaPlanta(opcao, opcoes = {}) {
  const o = opcoes && typeof opcoes === 'object' ? opcoes : {};
  if (!opcao || !Array.isArray(opcao.pavimentos) || !opcao.pavimentos.length) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" class="planta planta-vazia"><text x="50" y="20" font-size="8" text-anchor="middle">Sem planta</text></svg>';
  }
  const opc = o.espelhar ? espelharOpcao(opcao) : opcao;
  const arq = o.nivel === 'arquitetonica';
  const tema = { ...(TEMAS_DA_PLANTA[o.tema] || TEMAS_DA_PLANTA.claro), ...(o.cores && typeof o.cores === 'object' ? o.cores : {}) };
  const { pav, indice } = escolherPavimento(opc, o.pavimento);
  const W = pav.largura;
  const L = pav.comprimento;
  const f = Math.max(12, Math.min(48, Math.round(Math.max(W, L) / 38)));
  const fino = Math.max(1, f / 12);
  const aviso = typeof o.aviso === 'string' && o.aviso.trim() ? o.aviso : AVISO_DA_PLANTA;
  // churrasqueira e fogão a lenha: postos na opção já espelhada, só no térreo; a chaminé que sobe por fora da parede
  // pode passar do contorno, e a margem cresce para ela caber
  const fogos = indice === 0 && Array.isArray(o.fogos) && o.fogos.length ? posicionarFogos(opc, o.fogos) : [];
  const fora = { esq: 0, topo: 0, dir: 0, frente: 0 };
  for (const fg of fogos) {
    fora.esq = Math.max(fora.esq, -fg.chamine.x1);
    fora.topo = Math.max(fora.topo, -fg.chamine.y1);
    fora.dir = Math.max(fora.dir, fg.chamine.x2 - W);
    fora.frente = Math.max(fora.frente, fg.chamine.y2 - L);
  }
  const ml = (arq ? 6 * f : 2 * f) + fora.esq;
  const mt = (arq ? 6 * f : 2 * f) + fora.topo;
  const mr = 2 * f + fora.dir;
  const larguraTotal = ml + W + mr;
  const caracteresPorLinha = Math.max(20, Math.floor((larguraTotal - 2 * f) / (0.56 * f * 0.9)));
  const partes = [];
  const ext = (pav.paredes || []).filter((p) => p.externa);
  const comodos = pav.comodos || [];

  // pisos e contorno dos cômodos
  for (const c of comodos) {
    const cor = REFERENCIAS.coresDoPiso[c.zona] || REFERENCIAS.coresDoPiso.social;
    partes.push(el('rect', {
      x: c.x, y: c.y, width: c.largura, height: c.comprimento,
      fill: tema.piso ? cor : 'none', 'fill-opacity': tema.piso ? tema.opacidadeDoPiso : undefined,
      stroke: arq ? 'none' : tema.linha, 'stroke-width': arq ? undefined : fino * 1.5,
      class: `planta-comodo planta-comodo-${c.zona || 'social'}`, 'data-comodo': c.id,
    }));
    if (c.integra && Array.isArray(c.partes)) {
      const [a, b] = c.partes;
      if (a && b) {
        const vertical = a.y === b.y && a.comprimento === b.comprimento;
        const x = vertical ? Math.max(a.x, b.x) : c.x;
        const y = vertical ? c.y : Math.max(a.y, b.y);
        partes.push(el('line', {
          x1: x, y1: y, x2: vertical ? x : c.x + c.largura, y2: vertical ? c.y + c.comprimento : y,
          stroke: tema.fina, 'stroke-width': fino, 'stroke-dasharray': `${n(fino * 6)} ${n(fino * 5)}`, class: 'planta-divisa',
        }));
      }
      if (c.bancada) {
        partes.push(el('rect', {
          x: c.bancada.x, y: c.bancada.y, width: c.bancada.largura, height: c.bancada.comprimento,
          fill: 'none', stroke: tema.linha, 'stroke-width': fino * 1.2, class: 'planta-bancada',
        }));
      }
    }
  }

  // escada: os degraus (na escada em "U", os dois lances, o patamar e a seta que sobe)
  if (pav.escada) {
    let s = '';
    for (const l of linhasDaEscada(pav.escada)) {
      s += el('line', {
        x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2,
        stroke: l.tipo === 'contorno' ? tema.linha : tema.fina, 'stroke-width': l.tipo === 'degrau' ? fino : fino * 1.4,
      });
    }
    partes.push(el('g', { class: 'planta-escada' }, s));
  }

  // paredes
  const aberturas = [...(pav.portas || []), ...(pav.janelas || [])];
  if (arq) {
    let s = '';
    for (const p of pav.paredes || []) {
      const furos = aberturas.filter((a) => a.parede !== undefined && pav.paredes[a.parede] === p);
      for (const t of trechosCheios(p, furos)) {
        s += el('rect', { x: t.x1, y: t.y1, width: t.x2 - t.x1, height: t.y2 - t.y1, fill: tema.parede, stroke: 'none' });
      }
    }
    partes.push(el('g', { class: 'planta-parede' }, s));
  } else {
    partes.push(el('rect', { x: 0, y: 0, width: W, height: L, fill: 'none', stroke: tema.linha, 'stroke-width': fino * 3, class: 'planta-contorno' }));
    // no estudo, as aberturas das paredes externas aparecem como um corte no contorno
    let s = '';
    for (const a of aberturas) {
      const p = pav.paredes[a.parede];
      if (!p?.externa) continue;
      const h = a.orientacao === 'h';
      const y = p.lado === 'frente' ? L : 0;
      const x = p.lado === 'direita' ? W : 0;
      s += h
        ? el('line', { x1: a.x1, y1: y, x2: a.x2, y2: y, stroke: tema.papel, 'stroke-width': fino * 4 })
        : el('line', { x1: x, y1: a.y1, x2: x, y2: a.y2, stroke: tema.papel, 'stroke-width': fino * 4 });
    }
    partes.push(el('g', { class: 'planta-cortes' }, s));
  }

  // portas
  {
    let s = '';
    for (const d of pav.portas || []) {
      const g = desenhoDaPorta(d, comodos);
      if (g) s += arcoSvg(g, tema.linha, 'planta-porta', fino);
      if (d.tipo === 'portao') {
        const h = d.orientacao === 'h';
        const meio = h ? (d.y1 + d.y2) / 2 : (d.x1 + d.x2) / 2;
        s += h
          ? el('line', { x1: d.x1, y1: meio, x2: d.x2, y2: meio, stroke: tema.linha, 'stroke-width': fino, 'stroke-dasharray': `${n(fino * 8)} ${n(fino * 4)}` })
          : el('line', { x1: meio, y1: d.y1, x2: meio, y2: d.y2, stroke: tema.linha, 'stroke-width': fino, 'stroke-dasharray': `${n(fino * 8)} ${n(fino * 4)}` });
      }
      if (d.principal) {
        const cx = (d.x1 + d.x2) / 2;
        const cy = (d.y1 + d.y2) / 2;
        const p = pav.paredes[d.parede];
        if (p?.externa) {
          const t = f * 0.7;
          const pontos = p.lado === 'frente' ? [[cx, L + 0.4 * f], [cx - t, L + 0.4 * f + 1.2 * t], [cx + t, L + 0.4 * f + 1.2 * t]]
            : p.lado === 'fundo' ? [[cx, -0.4 * f], [cx - t, -0.4 * f - 1.2 * t], [cx + t, -0.4 * f - 1.2 * t]]
              : p.lado === 'esquerda' ? [[-0.4 * f, cy], [-0.4 * f - 1.2 * t, cy - t], [-0.4 * f - 1.2 * t, cy + t]]
                : [[W + 0.4 * f, cy], [W + 0.4 * f + 1.2 * t, cy - t], [W + 0.4 * f + 1.2 * t, cy + t]];
          s += el('polygon', { points: pontos.map(([x, y]) => `${n(x)},${n(y)}`).join(' '), fill: tema.linha, class: 'planta-entrada' });
        }
      }
    }
    partes.push(el('g', { class: 'planta-porta' }, s));
  }

  // janelas: linha dupla dentro da parede
  {
    let s = '';
    for (const j of pav.janelas || []) {
      const h = j.orientacao === 'h';
      if (arq) s += el('rect', { x: j.x1, y: j.y1, width: j.x2 - j.x1, height: j.y2 - j.y1, fill: tema.papel, stroke: tema.linha, 'stroke-width': fino });
      const esp = h ? j.y2 - j.y1 : j.x2 - j.x1;
      for (const k of [1 / 3, 2 / 3]) {
        s += h
          ? el('line', { x1: j.x1, y1: j.y1 + esp * k, x2: j.x2, y2: j.y1 + esp * k, stroke: tema.janela, 'stroke-width': fino * 1.4 })
          : el('line', { x1: j.x1 + esp * k, y1: j.y1, x2: j.x1 + esp * k, y2: j.y2, stroke: tema.janela, 'stroke-width': fino * 1.4 });
      }
    }
    partes.push(el('g', { class: 'planta-janela' }, s));
  }

  if (fogos.length) partes.push(el('g', { class: 'planta-fogos', 'font-family': 'system-ui, sans-serif' }, svgDosFogos(fogos, tema, fino, f)));

  // nomes, áreas (e medidas na arquitetônica)
  {
    let s = '';
    // o giro de cada porta (o quadrado da folha) no cômodo para onde ela abre: o texto fica fora dele
    const giros = new Map();
    for (const d of pav.portas || []) {
      const g = desenhoDaPorta(d, comodos);
      if (!g) continue;
      const xs = [g.dobradica[0], g.ponta[0], g.fechada[0]];
      const ys = [g.dobradica[1], g.ponta[1], g.fechada[1]];
      const caixa = { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys), hx: g.dobradica[0], hy: g.dobradica[1], r: g.raio };
      giros.set(d.abreParaDentroDe, [...(giros.get(d.abreParaDentroDe) || []), caixa]);
    }
    for (const fogo of fogos) giros.set(fogo.comodo, [...(giros.get(fogo.comodo) || []), areaDoFogo(fogo)]);
    for (const c of comodos) {
      const centro = { x: c.x + c.largura / 2, y: c.y + c.comprimento / 2 };
      const menor = Math.min(c.largura, c.comprimento);
      let tam = Math.max(8, Math.min(f, menor / 4.2));
      const girar = c.largura < c.comprimento * 0.7 && c.largura < 6 * tam ? -90 : 0;
      const largura = (girar ? c.comprimento : c.largura) * 0.92;
      // o nome cabe: primeiro diminui a letra (até 3/4), depois usa a forma curta ("WC suíte"); só então corta com "…"
      let nome = String(c.nome ?? '');
      const cabeCom = (n) => largura / (Math.max(1, n) * 0.58);
      if (cabeCom(nome.length) < tam) {
        const minimo = Math.max(7, tam * 0.75);
        if (cabeCom(nome.length) < minimo) nome = abreviarNome(nome);
        tam = Math.max(minimo, Math.min(tam, cabeCom(nome.length)));
      }
      const maxCar = Math.max(4, Math.floor(largura / (tam * 0.58) + 1e-6));
      const linhas = [cortar(nome, maxCar), textoDaArea(c.area)];
      if (arq && c.tipo !== 'escada') linhas.push(`${metros(c.largura)} × ${metros(c.comprimento)}`);
      const passo = tam * 1.25;
      // meia largura e meia altura do bloco de texto (sem girar: largura do texto mais longo, altura das linhas)
      const meioTexto = Math.max(...linhas.map((l, i) => l.length * 0.58 * (i === 0 ? tam : tam * 0.85))) / 2;
      const meioLinhas = (linhas.length * passo) / 2;
      const { x: cx, y: cy } = lugarDoTexto(c, centro, girar ? meioLinhas : meioTexto, girar ? meioTexto : meioLinhas, giros.get(c.id) || []);
      const y0 = cy - ((linhas.length - 1) * passo) / 2;
      linhas.forEach((l, i) => {
        const ty = girar ? cy : y0 + i * passo;
        const tx = girar ? cx - ((linhas.length - 1) * passo) / 2 + i * passo : cx;
        s += texto(tx, ty, l, {
          tamanho: i === 0 ? tam : tam * 0.85, cor: i === 0 ? tema.texto : tema.texto2, classe: i === 0 ? 'planta-nome' : 'planta-area',
          peso: i === 0 ? 600 : undefined, girar: girar || undefined,
        });
      });
    }
    partes.push(el('g', { class: 'planta-texto', 'font-family': 'system-ui, sans-serif' }, s));
  }

  // cotas (só na arquitetônica)
  if (arq) {
    const E = ext.find((p) => p.lado === 'fundo')?.espessura ?? 15;
    const est = { cor: tema.cota, tamanho: f * 0.8, linha: fino };
    let s = '';
    const deCima = comodos.filter((c) => c.y === E);
    const pontosX = cadeia([0, W, ...deCima.flatMap((c) => [c.x, c.x + c.largura])]);
    const y1 = -2 * f;
    const y2 = -4.2 * f;
    for (const x of pontosX) s += el('line', { x1: x, y1: -0.3 * f, x2: x, y2: y1 - 0.4 * f, stroke: tema.cota, 'stroke-width': fino * 0.7 });
    for (const c of deCima) s += cota(c.x, y1, c.x + c.largura, y1, metros(c.largura), est);
    s += el('line', { x1: 0, y1: -0.3 * f, x2: 0, y2: y2 - 0.4 * f, stroke: tema.cota, 'stroke-width': fino * 0.7 })
      + el('line', { x1: W, y1: -0.3 * f, x2: W, y2: y2 - 0.4 * f, stroke: tema.cota, 'stroke-width': fino * 0.7 });
    s += cota(0, y2, W, y2, metros(W), est);
    const daEsquerda = comodos.filter((c) => c.x === E);
    const pontosY = cadeia([0, L, ...daEsquerda.flatMap((c) => [c.y, c.y + c.comprimento])]);
    const x1 = -2 * f;
    const x2 = -4.2 * f;
    for (const y of pontosY) s += el('line', { x1: -0.3 * f, y1: y, x2: x1 - 0.4 * f, y2: y, stroke: tema.cota, 'stroke-width': fino * 0.7 });
    for (const c of daEsquerda) s += cota(x1, c.y, x1, c.y + c.comprimento, metros(c.comprimento), est);
    s += el('line', { x1: -0.3 * f, y1: 0, x2: x2 - 0.4 * f, y2: 0, stroke: tema.cota, 'stroke-width': fino * 0.7 })
      + el('line', { x1: -0.3 * f, y1: L, x2: x2 - 0.4 * f, y2: L, stroke: tema.cota, 'stroke-width': fino * 0.7 });
    s += cota(x2, 0, x2, L, metros(L), est);
    partes.push(el('g', { class: 'planta-cota', 'font-family': 'system-ui, sans-serif' }, s));
  }

  // FRENTE
  let y = L + 2.6 * f + fora.frente;
  partes.push(texto(W / 2, y, 'FRENTE', { tamanho: f * 0.95, cor: tema.texto, classe: 'planta-frente', peso: 700 }));
  y += 1.6 * f;

  // quadro de áreas e carimbo (arquitetônica)
  const rodape = [];
  if (arq) {
    const lista = (opc.quadroDeAreas?.comodos || []).filter((c) => !c.pavimento || c.pavimento === pav.nome);
    const colunas = larguraTotal > 40 * f ? 2 : 1;
    const larguraDaColuna = (larguraTotal - 2 * f) / colunas;
    const x0 = -ml + f;
    const passo = 1.35 * f;
    rodape.push(texto(x0, y, 'Quadro de áreas', { tamanho: f, cor: tema.texto, classe: 'planta-quadro', ancora: 'start', peso: 700 }));
    y += passo * 1.2;
    const linhas = Math.ceil(lista.length / colunas);
    const maxCar = Math.max(6, Math.floor((larguraDaColuna - 6 * f) / (0.5 * f)));
    lista.forEach((c, i) => {
      const col = Math.floor(i / linhas);
      const lin = i % linhas;
      const xx = x0 + col * larguraDaColuna;
      const yy = y + lin * passo;
      rodape.push(texto(xx, yy, cortar(String(c.nome ?? '').length > maxCar ? abreviarNome(c.nome) : c.nome, maxCar), { tamanho: f * 0.8, cor: tema.texto, classe: 'planta-quadro', ancora: 'start' }));
      rodape.push(texto(xx + larguraDaColuna - 1.5 * f, yy, textoDaArea(c.area), { tamanho: f * 0.8, cor: tema.texto, classe: 'planta-quadro', ancora: 'end' }));
    });
    y += linhas * passo + 0.4 * f;
    rodape.push(el('line', { x1: x0, y1: y - 0.6 * f, x2: x0 + larguraTotal - 2 * f, y2: y - 0.6 * f, stroke: tema.fina, 'stroke-width': fino }));
    const q = opc.quadroDeAreas || {};
    const totais = [['Área útil', q.areaUtil], ['Área construída', q.areaConstruida]];
    if (q.areaDoTerreno) totais.push(['Área do terreno', q.areaDoTerreno]);
    for (const [rotulo, valor] of totais) {
      if (!(valor > 0)) continue;
      y += 0.2 * f;
      rodape.push(texto(x0, y, rotulo, { tamanho: f * 0.8, cor: tema.texto, classe: 'planta-quadro', ancora: 'start', peso: 600 }));
      rodape.push(texto(x0 + larguraDaColuna - 1.5 * f, y, textoDaArea(valor), { tamanho: f * 0.8, cor: tema.texto, classe: 'planta-quadro', ancora: 'end', peso: 600 }));
      y += passo;
    }
    y += 0.8 * f;
    // carimbo
    const linhasDoCarimbo = [
      [o.titulo ? String(o.titulo) : 'Planta baixa', 1, 700],
      [`${pav.nome}${opc.pavimentos.length > 1 ? ` (${indice + 1} de ${opc.pavimentos.length})` : ''} · Opção ${opc.id}${opc.nome ? `: ${opc.nome}` : ''}`, 0.8, 400],
      ...(o.data ? [[`Data: ${o.data}`, 0.8, 400]] : []),
      ...(o.escalaTexto ? [[`Escala: ${o.escalaTexto}`, 0.8, 400]] : []),
      ['Medidas em metros', 0.8, 400],
    ];
    // no carimbo, o que não cabe numa linha desce para a de baixo (o nome da opção nunca sai cortado)
    const quebradas = linhasDoCarimbo.flatMap(([t, tam, peso]) => quebrarLinhas(t, Math.max(12, Math.floor((caracteresPorLinha * 0.9) / tam)))
      .map((linha) => [linha, tam, peso]));
    const altura = quebradas.length * passo + 1.2 * f;
    rodape.push(el('rect', { x: x0 - 0.5 * f, y, width: larguraTotal - f, height: altura, fill: 'none', stroke: tema.linha, 'stroke-width': fino * 1.5, class: 'planta-carimbo' }));
    let yc = y + 1.1 * f;
    for (const [t, tam, peso] of quebradas) {
      rodape.push(texto(x0, yc, t, { tamanho: f * tam, cor: tema.texto, classe: 'planta-carimbo', ancora: 'start', peso }));
      yc += passo;
    }
    y += altura + 1.2 * f;
  } else if (o.titulo) {
    rodape.push(texto(-ml + f, y, cortar(o.titulo, caracteresPorLinha), { tamanho: f, cor: tema.texto, classe: 'planta-titulo', ancora: 'start', peso: 700 }));
    y += 1.5 * f;
  }
  // aviso do dono (sempre)
  for (const linha of quebrarLinhas(aviso, caracteresPorLinha)) {
    rodape.push(texto(-ml + f, y, linha, { tamanho: f * 0.8, cor: tema.texto, classe: 'planta-aviso', ancora: 'start', peso: 600 }));
    y += 1.2 * f;
  }
  // os avisos da opção vão no arquivo (quem recebe a planta fica sabendo o que rever)
  const pontos = arq ? pontosARever(opcao) : [];
  if (pontos.length) {
    y += 0.4 * f;
    rodape.push(texto(-ml + f, y, 'Pontos a rever:', { tamanho: f * 0.8, cor: tema.texto, classe: 'planta-pontos', ancora: 'start', peso: 700 }));
    y += 1.2 * f;
    for (const ponto of pontos) {
      for (const linha of quebrarLinhas(`- ${ponto}`, caracteresPorLinha)) {
        rodape.push(texto(-ml + f, y, linha, { tamanho: f * 0.8, cor: tema.texto, classe: 'planta-pontos', ancora: 'start' }));
        y += 1.2 * f;
      }
    }
  }
  partes.push(el('g', { class: 'planta-rodape', 'font-family': 'system-ui, sans-serif' }, rodape.join('')));

  // marca-d'água do estudo
  if (!arq) {
    const tam = Math.min(W, L) / 3.2;
    partes.push(texto(W / 2, L / 2, 'ESTUDO', {
      tamanho: tam, cor: tema.marca, classe: 'planta-marca', peso: 800, girar: -28, opacidade: 0.1,
    }));
  }

  const vb = [-ml, -mt, larguraTotal, mt + y + f];
  const rotulo = `${arq ? 'Planta arquitetônica' : 'Estudo da planta'}: ${pav.nome}, opção ${opc.id}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(n).join(' ')}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escaparSvg(rotulo)}" class="planta planta-${arq ? 'arquitetonica' : 'estudo'} planta-tema-${TEMAS_DA_PLANTA[o.tema] ? o.tema : 'claro'}" font-family="system-ui, sans-serif">`
    + `<title>${escaparSvg(rotulo)}</title>`
    + el('rect', { x: vb[0], y: vb[1], width: vb[2], height: vb[3], fill: tema.fundo, class: 'planta-fundo' })
    + partes.join('')
    + '</svg>';
}
