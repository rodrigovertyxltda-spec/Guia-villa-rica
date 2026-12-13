// Planta em DXF (Marco 5): o arquivo que o arquiteto ou o engenheiro abre no programa de desenho dele. Sai em DXF
// R12 ASCII (AC1009), o formato que qualquer programa de CAD abre.
//
// - Unidade: METROS (a planta da regra é em centímetros; aqui divide por 100). O carimbo escreve "Unidades: metros".
// - O y sobe para o fundo da casa: a frente (a rua) fica embaixo, como no SVG.
// - Camadas com cor: PAREDES, PORTAS, JANELAS, COTAS, TEXTOS, ESCADA e CARIMBO.
// - Paredes em POLYLINE fechada (as duas faces de cada trecho, com os vãos de porta e janela abertos); portas em LINE
//   (a folha) + ARC (a abertura); janelas em LINE (linha dupla); cotas em LINE + TEXT (sem a entidade DIMENSION, que
//   cada programa desenha de um jeito).
// - Texto só em ASCII: os acentos caem (ç vira c, ã vira a, ² vira 2), sem quebra de linha nem caractere de controle.
// - O aviso do dono vai no carimbo. O nome do app nunca vai no arquivo.
// Regra pura: monta texto, sem DOM e sem relógio (a data chega por parâmetro).

import { AVISO_DA_PLANTA, espelharOpcao, metros, textoDaArea } from './planta.js';
import { desenhoDaPorta, linhasDaEscada, pontosARever, quebrarLinhas } from './planta-svg.js';

/** Camadas do arquivo e a cor de cada uma (índice de cor do CAD). */
export const CAMADAS_DO_DXF = Object.freeze({
  PAREDES: 7,
  PORTAS: 3,
  JANELAS: 5,
  COTAS: 1,
  TEXTOS: 7,
  ESCADA: 6,
  CARIMBO: 8,
});

const TROCAS = Object.freeze({
  '²': '2', '³': '3', '¹': '1', '×': 'x', '·': '-', '–': '-', '—': '-', '−': '-', '“': '"', '”': '"', '‘': "'", '’': "'",
  '…': '...', 'º': 'o', 'ª': 'a', '°': 'o', 'ß': 'ss', 'æ': 'ae', 'Æ': 'AE', 'ø': 'o', 'Ø': 'O', '«': '"', '»': '"', '€': 'EUR',
});

/**
 * Texto para o DXF: só ASCII que se imprime (de 32 a 126), sem acento, sem quebra de linha, até 250 letras.
 * "Área de serviço — 4,5 m²" vira "Area de servico - 4,5 m2". "%%" vira "%" e "^" vira "^ ", porque o CAD
 * lê "%%u", "%%c" e "^J" como códigos (sublinhado, Ø, controle).
 */
export function textoAscii(texto) {
  return String(texto ?? '')
    .replace(/[²³¹×·–—−“”‘’…ºª°ßæÆøØ«»€]/g, (c) => TROCAS[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/%{2,}/g, '%')
    .replace(/\^/g, '^ ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 250);
}

/** Largura de uma letra do texto do CAD, em partes da altura (a fonte simples do R12 fica perto de 0,6 a 0,7). */
const LARGURA_DA_LETRA = 0.7;
/** Altura mínima do nome do cômodo, em metros. */
const LETRA_MINIMA = 0.08;

/** Corta o texto com "..." para caber na largura (metros) com a altura dada. */
function cortarTexto(texto, largura, altura) {
  const cabem = Math.floor(largura / (LARGURA_DA_LETRA * altura));
  if (texto.length <= cabem) return texto;
  return cabem <= 3 ? texto.slice(0, Math.max(1, cabem)) : `${texto.slice(0, cabem - 3).trimEnd()}...`;
}

function num(v) {
  const x = Math.round(Number(v) * 10000) / 10000;
  if (!Number.isFinite(x) || Object.is(x, -0)) return '0.0';
  const s = String(x);
  return s.includes('.') || s.includes('e') ? s : `${s}.0`;
}

/** Quem escreve as entidades do DXF (pares de código e valor). Os desenhos do estudo usam o mesmo. */
export class Escritor {
  constructor() {
    this.linhas = [];
  }

  par(codigo, valor) {
    this.linhas.push(String(codigo).padStart(3, ' '), String(valor));
  }

  linha(camada, x1, y1, x2, y2) {
    this.par(0, 'LINE');
    this.par(8, camada);
    this.par(10, num(x1)); this.par(20, num(y1)); this.par(30, '0.0');
    this.par(11, num(x2)); this.par(21, num(y2)); this.par(31, '0.0');
  }

  arco(camada, cx, cy, raio, inicio, fim) {
    this.par(0, 'ARC');
    this.par(8, camada);
    this.par(10, num(cx)); this.par(20, num(cy)); this.par(30, '0.0');
    this.par(40, num(raio));
    this.par(50, num(inicio));
    this.par(51, num(fim));
  }

  texto(camada, x, y, altura, conteudo, { alinhar = 'esquerda', girar = 0 } = {}) {
    const t = textoAscii(conteudo);
    if (!t) return;
    this.par(0, 'TEXT');
    this.par(8, camada);
    this.par(10, num(x)); this.par(20, num(y)); this.par(30, '0.0');
    this.par(40, num(altura));
    this.par(1, t);
    if (girar) this.par(50, num(girar));
    if (alinhar === 'centro') {
      this.par(72, 1);
      this.par(11, num(x)); this.par(21, num(y)); this.par(31, '0.0');
    }
  }

  poligono(camada, pontos) {
    this.par(0, 'POLYLINE');
    this.par(8, camada);
    this.par(66, 1);
    this.par(10, '0.0'); this.par(20, '0.0'); this.par(30, '0.0');
    this.par(70, 1);
    for (const [x, y] of pontos) {
      this.par(0, 'VERTEX');
      this.par(8, camada);
      this.par(10, num(x)); this.par(20, num(y)); this.par(30, '0.0');
    }
    this.par(0, 'SEQEND');
    this.par(8, camada);
  }

  retangulo(camada, x1, y1, x2, y2) {
    this.poligono(camada, [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
  }

  /** Linha aberta por vários pontos (POLYLINE sem fechar). */
  polilinha(camada, pontos) {
    this.par(0, 'POLYLINE');
    this.par(8, camada);
    this.par(66, 1);
    this.par(10, '0.0'); this.par(20, '0.0'); this.par(30, '0.0');
    this.par(70, 0);
    for (const [x, y] of pontos) {
      this.par(0, 'VERTEX');
      this.par(8, camada);
      this.par(10, num(x)); this.par(20, num(y)); this.par(30, '0.0');
    }
    this.par(0, 'SEQEND');
    this.par(8, camada);
  }

  circulo(camada, cx, cy, raio) {
    this.par(0, 'CIRCLE');
    this.par(8, camada);
    this.par(10, num(cx)); this.par(20, num(cy)); this.par(30, '0.0');
    this.par(40, num(raio));
  }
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

const angulo = (dx, dy) => ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;

/**
 * A planta de um pavimento em DXF R12 ASCII, em metros.
 * @param {object} opcao uma opção de gerarPlantas
 * @param {{pavimento?: number|string, titulo?: string, data?: string, aviso?: string, espelhar?: boolean}} [opcoes]
 * @returns {string} o texto do arquivo (linhas com \r\n, termina em EOF)
 */
export function dxfDaPlanta(opcao, opcoes = {}) {
  const o = opcoes && typeof opcoes === 'object' ? opcoes : {};
  const opc = opcao && o.espelhar ? espelharOpcao(opcao) : opcao;
  const { pav, indice } = escolherPavimento(opc, o.pavimento);
  const W = pav ? pav.largura / 100 : 1;
  const L = pav ? pav.comprimento / 100 : 1;
  // cm da planta (y do fundo para a frente) para metros do DXF (y da frente para o fundo)
  const X = (x) => x / 100;
  const Y = (y) => L - y / 100;
  const ent = new Escritor();
  const altura = 0.2;
  let yMin = 0;

  if (pav) {
    const aberturas = [...(pav.portas || []), ...(pav.janelas || [])];
    // paredes: cada trecho cheio é um retângulo fechado (as duas faces)
    for (const p of pav.paredes || []) {
      const furos = aberturas.filter((a) => pav.paredes[a.parede] === p);
      for (const t of trechosCheios(p, furos)) ent.retangulo('PAREDES', X(t.x1), Y(t.y2), X(t.x2), Y(t.y1));
    }
    // portas: folha e abertura
    for (const d of pav.portas || []) {
      const g = desenhoDaPorta(d, pav.comodos || []);
      if (g) {
        const H = [X(g.dobradica[0]), Y(g.dobradica[1])];
        const P = [X(g.ponta[0]), Y(g.ponta[1])];
        const F = [X(g.fechada[0]), Y(g.fechada[1])];
        ent.linha('PORTAS', H[0], H[1], P[0], P[1]);
        const aP = angulo(P[0] - H[0], P[1] - H[1]);
        const aF = angulo(F[0] - H[0], F[1] - H[1]);
        const [ini, fim] = (aF - aP + 360) % 360 <= 180 ? [aP, aF] : [aF, aP];
        ent.arco('PORTAS', H[0], H[1], g.raio / 100, ini, fim);
      } else if (d.tipo === 'portao') {
        const h = d.orientacao === 'h';
        if (h) ent.linha('PORTAS', X(d.x1), Y((d.y1 + d.y2) / 2), X(d.x2), Y((d.y1 + d.y2) / 2));
        else ent.linha('PORTAS', X((d.x1 + d.x2) / 2), Y(d.y1), X((d.x1 + d.x2) / 2), Y(d.y2));
      }
    }
    // janelas: linha dupla e os batentes
    for (const j of pav.janelas || []) {
      const h = j.orientacao === 'h';
      if (h) {
        const e = j.y2 - j.y1;
        for (const k of [1 / 3, 2 / 3]) ent.linha('JANELAS', X(j.x1), Y(j.y1 + e * k), X(j.x2), Y(j.y1 + e * k));
        ent.linha('JANELAS', X(j.x1), Y(j.y1), X(j.x1), Y(j.y2));
        ent.linha('JANELAS', X(j.x2), Y(j.y1), X(j.x2), Y(j.y2));
      } else {
        const e = j.x2 - j.x1;
        for (const k of [1 / 3, 2 / 3]) ent.linha('JANELAS', X(j.x1 + e * k), Y(j.y1), X(j.x1 + e * k), Y(j.y2));
        ent.linha('JANELAS', X(j.x1), Y(j.y1), X(j.x2), Y(j.y1));
        ent.linha('JANELAS', X(j.x1), Y(j.y2), X(j.x2), Y(j.y2));
      }
    }
    // escada: os degraus
    if (pav.escada) {
      for (const l of linhasDaEscada(pav.escada)) ent.linha('ESCADA', X(l.x1), Y(l.y1), X(l.x2), Y(l.y2));
    }
    // nomes, áreas e medidas dos cômodos
    for (const c of pav.comodos || []) {
      const cx = X(c.x + c.largura / 2);
      const cy = Y(c.y + c.comprimento / 2);
      // o texto cabe na largura do cômodo: diminui até a letra mínima e, se ainda não couber, corta o nome com "..."
      const util = (c.largura / 100) * 0.9;
      const area = textoDaArea(c.area);
      const medidas = c.tipo !== 'escada' ? `${metros(c.largura)} x ${metros(c.comprimento)}` : '';
      const maisLonga = Math.max(textoAscii(area).length, medidas.length);
      const tam = Math.floor(10000 * Math.max(LETRA_MINIMA, Math.min(altura, Math.min(c.largura, c.comprimento) / 100 / 5,
        util / (LARGURA_DA_LETRA * Math.max(1, textoAscii(c.nome).length)), util / (LARGURA_DA_LETRA * 0.75 * Math.max(1, maisLonga))))) / 10000;
      ent.texto('TEXTOS', cx, cy + tam * 0.9, tam, cortarTexto(textoAscii(c.nome), util, tam), { alinhar: 'centro' });
      ent.texto('TEXTOS', cx, cy - tam * 0.5, tam * 0.75, cortarTexto(textoAscii(area), util, tam * 0.75), { alinhar: 'centro' });
      if (medidas) ent.texto('TEXTOS', cx, cy - tam * 1.6, tam * 0.75, cortarTexto(medidas, util, tam * 0.75), { alinhar: 'centro' });
    }
    // cotas: total e cômodos encostados no fundo (em cima) e na esquerda
    const E = (pav.paredes || []).find((p) => p.externa && p.lado === 'fundo')?.espessura ?? 15;
    const cotaH = (x1, x2, y, rotulo) => {
      ent.linha('COTAS', x1, y, x2, y);
      ent.linha('COTAS', x1, y - 0.08, x1, y + 0.08);
      ent.linha('COTAS', x2, y - 0.08, x2, y + 0.08);
      ent.texto('COTAS', (x1 + x2) / 2, y + 0.12, 0.15, rotulo, { alinhar: 'centro' });
    };
    const cotaV = (y1, y2, x, rotulo) => {
      ent.linha('COTAS', x, y1, x, y2);
      ent.linha('COTAS', x - 0.08, y1, x + 0.08, y1);
      ent.linha('COTAS', x - 0.08, y2, x + 0.08, y2);
      ent.texto('COTAS', x - 0.12, (y1 + y2) / 2, 0.15, rotulo, { alinhar: 'centro', girar: 90 });
    };
    for (const c of (pav.comodos || []).filter((x) => x.y === E)) cotaH(X(c.x), X(c.x + c.largura), L + 0.5, metros(c.largura));
    cotaH(0, W, L + 1, metros(pav.largura));
    for (const c of (pav.comodos || []).filter((x) => x.x === E)) cotaV(Y(c.y + c.comprimento), Y(c.y), -0.5, metros(c.comprimento));
    cotaV(0, L, -1, metros(pav.comprimento));

    // FRENTE e carimbo
    ent.texto('TEXTOS', W / 2, -0.6, 0.25, 'FRENTE', { alinhar: 'centro' });
    const aviso = typeof o.aviso === 'string' && o.aviso.trim() ? o.aviso : AVISO_DA_PLANTA;
    const porLinha = Math.max(30, Math.floor((W + 1) / (0.15 * 0.8)));
    const linhasDoAviso = quebrarLinhas(textoAscii(aviso), porLinha);
    const pontos = pontosARever(opcao);
    const linhas = [
      o.titulo ? String(o.titulo) : 'Planta baixa',
      `${pav.nome}${opc.pavimentos.length > 1 ? ` (${indice + 1} de ${opc.pavimentos.length})` : ''} - Opcao ${opc.id}${opc.nome ? `: ${opc.nome}` : ''}`,
      ...(o.data ? [`Data: ${o.data}`] : []),
      'Unidades: metros',
      ...linhasDoAviso,
      ...(pontos.length ? ['Pontos a rever:', ...pontos.flatMap((t) => quebrarLinhas(textoAscii(`- ${t}`), porLinha))] : []),
    ];
    const topo = -1.2;
    const alturaDoCarimbo = 0.3 * linhas.length + 0.3;
    ent.retangulo('CARIMBO', -1.2, topo - alturaDoCarimbo, W + 0.2, topo);
    linhas.forEach((t, i) => ent.texto('CARIMBO', -1.0, topo - 0.35 - i * 0.3, i === 0 ? 0.2 : 0.15, t));
    yMin = topo - alturaDoCarimbo;
  }

  return arquivoDxf({ camadas: [['0', 7], ...Object.entries(CAMADAS_DO_DXF)], entidades: ent, ext: { x1: -1.5, y1: yMin - 0.2, x2: W + 0.5, y2: L + 1.5 } });
}

/**
 * O arquivo DXF R12 inteiro: cabeçalho (extensão em metros), tipo de linha, camadas com cor, estilo de texto e as
 * entidades já escritas.
 * @param {{camadas: Array<[string, number]>, entidades: Escritor, ext: {x1: number, y1: number, x2: number, y2: number}}} o
 * @returns {string} o texto do arquivo (linhas com \r\n, termina em EOF)
 */
export function arquivoDxf({ camadas, entidades, ext }) {
  const w = new Escritor();
  const ent = entidades;
  // cabeçalho
  w.par(0, 'SECTION');
  w.par(2, 'HEADER');
  w.par(9, '$ACADVER');
  w.par(1, 'AC1009');
  w.par(9, '$EXTMIN');
  w.par(10, num(ext.x1)); w.par(20, num(ext.y1)); w.par(30, '0.0');
  w.par(9, '$EXTMAX');
  w.par(10, num(ext.x2)); w.par(20, num(ext.y2)); w.par(30, '0.0');
  w.par(9, '$LIMMIN');
  w.par(10, num(ext.x1)); w.par(20, num(ext.y1));
  w.par(9, '$LIMMAX');
  w.par(10, num(ext.x2)); w.par(20, num(ext.y2));
  w.par(0, 'ENDSEC');
  // tabelas: tipo de linha, camadas e estilo de texto
  w.par(0, 'SECTION');
  w.par(2, 'TABLES');
  w.par(0, 'TABLE');
  w.par(2, 'LTYPE');
  w.par(70, 1);
  w.par(0, 'LTYPE');
  w.par(2, 'CONTINUOUS');
  w.par(70, 0);
  w.par(3, 'Solid line');
  w.par(72, 65);
  w.par(73, 0);
  w.par(40, '0.0');
  w.par(0, 'ENDTAB');
  w.par(0, 'TABLE');
  w.par(2, 'LAYER');
  w.par(70, camadas.length);
  for (const [nome, cor] of camadas) {
    w.par(0, 'LAYER');
    w.par(2, nome);
    w.par(70, 0);
    w.par(62, cor);
    w.par(6, 'CONTINUOUS');
  }
  w.par(0, 'ENDTAB');
  w.par(0, 'TABLE');
  w.par(2, 'STYLE');
  w.par(70, 1);
  w.par(0, 'STYLE');
  w.par(2, 'STANDARD');
  w.par(70, 0);
  w.par(40, '0.0');
  w.par(41, '1.0');
  w.par(50, '0.0');
  w.par(71, 0);
  w.par(42, '0.2');
  w.par(3, 'txt');
  w.par(4, '');
  w.par(0, 'ENDTAB');
  w.par(0, 'ENDSEC');
  w.par(0, 'SECTION');
  w.par(2, 'BLOCKS');
  w.par(0, 'ENDSEC');
  w.par(0, 'SECTION');
  w.par(2, 'ENTITIES');
  w.linhas.push(...ent.linhas);
  w.par(0, 'ENDSEC');
  w.par(0, 'EOF');
  return `${w.linhas.join('\r\n')}\r\n`;
}
