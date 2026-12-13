// Desenhos do estudo (parte 3 do 3D, pedido do dono de 13/12/2026): o jogo de desenhos de ESTUDO que sai da planta
// escolhida e do 3D da mesma obra.
//
// - Planta baixa com os códigos das esquadrias (P1, J1...) e as linhas dos cortes (um desenho por pavimento);
// - Fachadas: frente, fundos e as duas laterais (js/nucleo/fachadas.js);
// - Cortes AA e BB (js/nucleo/cortes.js);
// - Planta de cobertura: as águas, a cumeeira, as setas de caimento com a inclinação em %, a calha onde a água não
//   cai pelo beiral;
// - Implantação: o lote (só quando a obra tem as medidas do terreno), a casa, os afastamentos e o acesso. O norte só
//   com o dado (a obra não guarda o norte: o desenho diz que não foi informado, não inventa);
// - Quadro de esquadrias (js/nucleo/esquadrias.js), com o mesmo código da planta e das fachadas;
// - Planta com layout: móveis simples por tipo de cômodo.
//
// Todo desenho leva o carimbo com o nome da obra, o nome do desenho, a data, a escala (ou "sem escala") e
// AVISO_DOS_DESENHOS; os de estrutura levam TEXTO_DO_ESTUDO nas notas. Saem em SVG (svgDoDesenho), DXF com uma camada
// por desenho (dxfDosDesenhos) e PDF, uma folha por desenho (js/nucleo/desenhos-pdf.js).
//
// Regra pura: sem tela, sem banco, sem relógio (a data chega por parâmetro).

import { metros, textoDaArea } from './planta.js';
import { abreviarNome, desenhoDaPorta, escaparSvg, linhasDaEscada, quebrarLinhas } from './planta-svg.js';
import { Escritor, arquivoDxf, textoAscii } from './dxf.js';
import { chaveDaAbertura, alturaDoVao } from './esquadrias.js';
import {
  AVISO_DOS_DESENHOS, ESTILOS_DO_DESENHO, TEXTO_DO_ESTUDO, area, caixaDoDesenho, circulo, cotaH, cotaV, estiloDaFace,
  etiquetaDeCodigo, larguraDoTexto, linha, modeloDoEstudo, novoDesenho, retangulo, seta, texto, textoDaInclinacao,
} from './desenhos-base.js';
import { FACHADAS, desenharVao, fachada } from './fachadas.js';
import { corte, escolherCortes } from './cortes.js';
import { caixaNoFogo, legendaDosFogos, pontoNoFogo, simboloDoFogo } from './churrasqueira-fogao.js';

export { AVISO_DOS_DESENHOS, TEXTO_DO_ESTUDO, modeloDoEstudo };

/** Os desenhos do estudo, na ordem da prancha (o id do pavimento entra no da planta: planta-0, planta-1). */
export const LISTA_DE_DESENHOS = Object.freeze([
  Object.freeze({ id: 'planta', nome: 'Planta baixa com esquadrias e cortes', tipo: 'planta' }),
  ...FACHADAS.map((x) => Object.freeze({ id: x.id, nome: x.nome, tipo: 'fachada' })),
  Object.freeze({ id: 'corte-aa', nome: 'Corte AA (longitudinal)', tipo: 'corte' }),
  Object.freeze({ id: 'corte-bb', nome: 'Corte BB (transversal)', tipo: 'corte' }),
  Object.freeze({ id: 'cobertura', nome: 'Planta de cobertura', tipo: 'cobertura' }),
  Object.freeze({ id: 'implantacao', nome: 'Implantação', tipo: 'implantacao' }),
  Object.freeze({ id: 'esquadrias', nome: 'Quadro de esquadrias', tipo: 'esquadrias' }),
  Object.freeze({ id: 'layout', nome: 'Planta com layout', tipo: 'layout' }),
]);

const num = (v, padrao = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : padrao;
};

// ───────────────────────── planta baixa (com códigos, cortes e, no layout, os móveis) ─────────────────────────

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

function arco(d, g, estilo = 'fina') {
  const [hx, hy] = g.dobradica;
  const [px, py] = g.ponta;
  const [fx, fy] = g.fechada;
  linha(d, [[hx, hy], [px, py]], 'contorno');
  const a0 = Math.atan2(py - hy, px - hx);
  let a1 = Math.atan2(fy - hy, fx - hx);
  while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
  while (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
  const pts = [];
  for (let i = 0; i <= 12; i += 1) {
    const ang = a0 + ((a1 - a0) * i) / 12;
    pts.push([hx + g.raio * Math.cos(ang), hy + g.raio * Math.sin(ang)]);
  }
  linha(d, pts, estilo, { tracejado: true });
}

/**
 * Onde vai a etiqueta do código: fora da casa na parede de fora; na parede de dentro, do lado do cômodo maior
 * (no corredor pequeno as etiquetas se amontoavam). Se cair em cima da linha de um corte, anda ao longo da parede.
 */
function lugarDaEtiqueta(pav, item, W, L, f, cortes = []) {
  const cx = (item.x1 + item.x2) / 2;
  const cy = (item.y1 + item.y2) / 2;
  const p = (pav.paredes || [])[item.parede];
  const fora = 1.9 * f;
  let lugar;
  let ao = item.orientacao === 'v' ? 'y' : 'x';
  if (p && p.externa) {
    if (p.lado === 'frente') lugar = [cx, L + fora];
    else if (p.lado === 'fundo') lugar = [cx, -fora];
    else if (p.lado === 'esquerda') lugar = [-fora, cy];
    else lugar = [W + fora, cy];
    ao = p.lado === 'frente' || p.lado === 'fundo' ? 'x' : 'y';
  } else {
    const dentro = 0.95 * f;
    const comodos = (item.entre || []).map((id) => (pav.comodos || []).find((x) => x.id === id)).filter(Boolean);
    const maior = comodos.sort((a, b) => (b.area || b.largura * b.comprimento) - (a.area || a.largura * a.comprimento))[0];
    if (item.orientacao === 'h') {
      const acima = maior ? maior.y + maior.comprimento <= item.y1 + 1 : false;
      lugar = [cx, acima ? item.y1 - dentro : item.y2 + dentro];
    } else {
      const esquerda = maior ? maior.x + maior.largura <= item.x1 + 1 : false;
      lugar = [esquerda ? item.x1 - dentro : item.x2 + dentro, cy];
    }
  }
  for (const ct of cortes) {
    const eixoDoCorte = ct.eixo; // 'x': linha vertical em x = valor; 'y': linha horizontal em y = valor
    if (eixoDoCorte === ao) {
      const i = ao === 'x' ? 0 : 1;
      const dist = lugar[i] - ct.valor;
      if (Math.abs(dist) < 1.3 * f) lugar[i] = ct.valor + (dist >= 0 ? 1.3 : -1.3) * f;
    }
  }
  return lugar;
}

/**
 * No layout, o nome do cômodo vai para um lugar livre: sem móvel e fora do giro das portas (no meio, ele caía em
 * cima da cama ou do carro). Sem lugar livre, fica no meio.
 */
function lugarDoNome(c, nome, tam, moveis, portas) {
  const w = Math.max(larguraDoTexto(nome, tam, 600), larguraDoTexto('00,0 m²', tam * 0.82)) + tam * 0.6;
  const h = tam * 2.6;
  const ocupados = [...moveis];
  for (const p of portas) {
    const r = (p.largura || 80) + 6;
    const cx = (p.x1 + p.x2) / 2;
    const cy = (p.y1 + p.y2) / 2;
    ocupados.push({ x1: cx - r, y1: cy - r, x2: cx + r, y2: cy + r });
  }
  const livre = (x, y) => x - w / 2 >= c.x + 4 && x + w / 2 <= c.x + c.largura - 4 && y - h / 2 >= c.y + 4
    && y + h / 2 <= c.y + c.comprimento - 4
    && ocupados.every((m) => x + w / 2 <= m.x1 || x - w / 2 >= m.x2 || y + h / 2 <= m.y1 || y - h / 2 >= m.y2);
  // sem lugar livre: o que cobre menos móvel, de preferência perto do meio
  const cobre = (x, y) => ocupados.reduce((t, m) => t + Math.max(0, Math.min(x + w / 2, m.x2) - Math.max(x - w / 2, m.x1))
    * Math.max(0, Math.min(y + h / 2, m.y2) - Math.max(y - h / 2, m.y1)), 0);
  const fr = [0.5, 0.35, 0.65, 0.22, 0.78, 0.12, 0.88];
  let melhor = null;
  for (const fy of fr) {
    for (const fx of fr) {
      const x = c.x + c.largura * fx;
      const y = c.y + c.comprimento * fy;
      if (livre(x, y)) return [x, y];
      const n = cobre(x, y) + (Math.abs(fx - 0.5) + Math.abs(fy - 0.5)) * w * h * 0.2;
      if (!melhor || n < melhor[2]) melhor = [x, y, n];
    }
  }
  return [melhor[0], melhor[1]];
}

/** Os móveis de um cômodo (retângulos simples, encostados na parede longe da porta). Só para o layout. */
function moveisDoComodo(c, portas, janelas) {
  const r = { x1: c.x, y1: c.y, x2: c.x + c.largura, y2: c.y + c.comprimento };
  const w = r.x2 - r.x1;
  const h = r.y2 - r.y1;
  const folga = 8;
  // o lado (de dentro do cômodo) mais longe das portas que abrem para ele ou ficam na borda dele
  const nasBordas = portas.filter((d) => d.x1 <= r.x2 + 16 && d.x2 >= r.x1 - 16 && d.y1 <= r.y2 + 16 && d.y2 >= r.y1 - 16);
  const lados = [
    { lado: 'fundo', livre: w, dist: (d) => Math.abs((d.y1 + d.y2) / 2 - r.y1) },
    { lado: 'frente', livre: w, dist: (d) => Math.abs((d.y1 + d.y2) / 2 - r.y2) },
    { lado: 'esquerda', livre: h, dist: (d) => Math.abs((d.x1 + d.x2) / 2 - r.x1) },
    { lado: 'direita', livre: h, dist: (d) => Math.abs((d.x1 + d.x2) / 2 - r.x2) },
  ];
  const nota = (l) => (nasBordas.length ? Math.min(...nasBordas.map((d) => l.dist(d))) : 1000) + l.livre * 0.05
    - janelas.filter((j) => (l.lado === 'fundo' && Math.abs(j.y1 - r.y1) < 20) || (l.lado === 'frente' && Math.abs(j.y2 - r.y2) < 20)
      || (l.lado === 'esquerda' && Math.abs(j.x1 - r.x1) < 20) || (l.lado === 'direita' && Math.abs(j.x2 - r.x2) < 20)).length * 40;
  const melhor = lados.slice().sort((a, b) => nota(b) - nota(a))[0].lado;
  // um móvel de largura a (ao longo da parede) e fundo b, encostado no lado escolhido, no meio dele
  const encostado = (a, b, lado = melhor, desloc = 0) => {
    if (lado === 'fundo' || lado === 'frente') {
      const x = Math.max(r.x1 + folga, Math.min(r.x2 - folga - a, (r.x1 + r.x2) / 2 - a / 2 + desloc));
      return lado === 'fundo' ? { x1: x, y1: r.y1 + folga, x2: x + a, y2: r.y1 + folga + b } : { x1: x, y1: r.y2 - folga - b, x2: x + a, y2: r.y2 - folga };
    }
    const y = Math.max(r.y1 + folga, Math.min(r.y2 - folga - a, (r.y1 + r.y2) / 2 - a / 2 + desloc));
    return lado === 'esquerda' ? { x1: r.x1 + folga, y1: y, x2: r.x1 + folga + b, y2: y + a } : { x1: r.x2 - folga - b, y1: y, x2: r.x2 - folga, y2: y + a };
  };
  const cabe = (m) => m.x2 - m.x1 <= w - 2 * folga + 0.1 && m.y2 - m.y1 <= h - 2 * folga + 0.1;
  const ao = (melhor === 'fundo' || melhor === 'frente') ? w : h;
  const fundo = (melhor === 'fundo' || melhor === 'frente') ? h : w;
  const lista = [];
  const por = (m, nome, extra = {}) => { if (m && cabe(m)) lista.push({ ...m, nome, ...extra }); };
  switch (c.tipo) {
    case 'quarto':
    case 'suite': {
      const casal = ao >= 230 && fundo >= 300;
      por(encostado(casal ? 140 : 90, 190), 'cama', { travesseiro: melhor });
      break;
    }
    case 'sala':
      if (ao >= 220 && fundo >= 250) por(encostado(200, 85), 'sofa', { encosto: melhor });
      break;
    case 'escritorio':
      if (ao >= 140) por(encostado(120, 60), 'mesa');
      break;
    case 'cozinha':
      if (ao >= 160) por(encostado(Math.min(ao - 2 * folga, 240), 60), 'bancada', { pia: true });
      break;
    case 'servico':
      if (ao >= 120) por(encostado(Math.min(ao - 2 * folga, 130), 60), 'tanque');
      break;
    case 'banheiro':
    case 'banheiro-suite':
    case 'lavabo':
      if (ao >= 70 && fundo >= 110) {
        por(encostado(40, 65, melhor, ao >= 150 ? -ao / 2 + 40 : 0), 'vaso', { lado: melhor });
        if (ao >= 150) por(encostado(55, 45, melhor, ao / 2 - 45), 'pia');
      }
      break;
    case 'garagem':
      if (w >= 240 && h >= 450) {
        const g = w >= h ? { x1: r.x1 + w / 2 - 225, y1: r.y1 + h / 2 - 90, x2: r.x1 + w / 2 + 225, y2: r.y1 + h / 2 + 90 }
          : { x1: r.x1 + w / 2 - 90, y1: r.y1 + h / 2 - 225, x2: r.x1 + w / 2 + 90, y2: r.y1 + h / 2 + 225 };
        por(g, 'carro');
      }
      break;
    case 'gourmet':
      if (ao >= 200) por(encostado(Math.min(ao - 2 * folga, 200), 60), 'bancada', { pia: true });
      break;
    default:
      break;
  }
  return lista;
}

function desenharMovel(d, m) {
  retangulo(d, m.x1, m.y1, m.x2, m.y2, 'movel');
  const w = m.x2 - m.x1;
  const h = m.y2 - m.y1;
  if (m.nome === 'cama') {
    // o travesseiro do lado da parede
    const t = 22;
    const lado = m.travesseiro;
    if (lado === 'fundo') retangulo(d, m.x1 + 8, m.y1 + 6, m.x2 - 8, m.y1 + 6 + t, 'movel');
    else if (lado === 'frente') retangulo(d, m.x1 + 8, m.y2 - 6 - t, m.x2 - 8, m.y2 - 6, 'movel');
    else if (lado === 'esquerda') retangulo(d, m.x1 + 6, m.y1 + 8, m.x1 + 6 + t, m.y2 - 8, 'movel');
    else retangulo(d, m.x2 - 6 - t, m.y1 + 8, m.x2 - 6, m.y2 - 8, 'movel');
  } else if (m.nome === 'sofa') {
    const t = 20;
    if (m.encosto === 'fundo') retangulo(d, m.x1, m.y1, m.x2, m.y1 + t, 'movel');
    else if (m.encosto === 'frente') retangulo(d, m.x1, m.y2 - t, m.x2, m.y2, 'movel');
    else if (m.encosto === 'esquerda') retangulo(d, m.x1, m.y1, m.x1 + t, m.y2, 'movel');
    else retangulo(d, m.x2 - t, m.y1, m.x2, m.y2, 'movel');
  } else if (m.nome === 'bancada' || m.nome === 'tanque' || m.nome === 'pia') {
    const cw = Math.min(50, w * 0.4);
    const ch = Math.min(40, h * 0.6);
    const cx = (m.x1 + m.x2) / 2;
    const cy = (m.y1 + m.y2) / 2;
    const [a, b] = w >= h ? [cw, ch] : [ch, cw];
    retangulo(d, cx - a / 2, cy - b / 2, cx + a / 2, cy + b / 2, 'movel');
  } else if (m.nome === 'vaso') {
    circulo(d, (m.x1 + m.x2) / 2, (m.y1 + m.y2) / 2, Math.min(w, h) * 0.38, 'fundo');
  } else if (m.nome === 'carro') {
    const r = Math.min(w, h) * 0.18;
    linha(d, [[m.x1 + r, m.y1 + r], [m.x2 - r, m.y2 - r]], 'fundo');
    linha(d, [[m.x1 + r, m.y2 - r], [m.x2 - r, m.y1 + r]], 'fundo');
  }
}

/** A área da peça (com a sigla na frente), para o móvel e o nome do cômodo saírem de cima. */
function areaDoFogo(fg) {
  return caixaNoFogo(fg, -4, fg.largura + 4, 0, fg.fundo + 34);
}

/** A churrasqueira e o fogão a lenha vistos de cima (os mesmos símbolos da planta da tela). */
function desenharFogos(d, fogos) {
  const f = d.f;
  for (const fg of fogos) {
    for (const p of simboloDoFogo(fg)) {
      if (p.forma === 'retangulo') retangulo(d, p.x1, p.y1, p.x2, p.y2, p.estilo === 'miolo' ? 'movel' : p.estilo === 'chamine' ? 'base' : 'fogo');
      else if (p.forma === 'circulo') circulo(d, p.x, p.y, p.r, p.estilo === 'chamine' ? 'base' : 'fina', p.estilo === 'chamine' ? { preenche: true } : {});
      else if (p.forma === 'linha') linha(d, p.pontos, 'fina');
      else if (p.forma === 'texto') {
        const tam = f * 0.7;
        const folga = fg.eixo === 'y' ? larguraDoTexto(p.texto, tam, 700) / 2 + 6 : tam * 0.6 + 4;
        const [x, y] = pontoNoFogo(fg, fg.largura / 2, fg.fundo + folga);
        texto(d, x, y, p.texto, { tam, peso: 700 });
      }
    }
  }
}

/**
 * A planta baixa de um pavimento, com as etiquetas das esquadrias e as linhas dos cortes (ou os móveis, no layout).
 * @param {object} modelo
 * @param {number} k o pavimento
 * @param {{layout?: boolean, cortes?: object[]}} [o]
 */
export function plantaDoPavimento(modelo, k, o = {}) {
  const pav = modelo.pavimentos[k];
  const varios = modelo.pavimentos.length > 1;
  const id = o.layout ? `layout-${k}` : `planta-${k}`;
  const nome = o.layout
    ? `Planta com layout${varios ? ` · ${pav.nome}` : ''}`
    : `Planta baixa${varios ? ` · ${pav.nome}` : ''} (esquadrias e cortes)`;
  const d = novoDesenho({ id, nome, tipo: o.layout ? 'layout' : 'planta', f: modelo.f });
  const f = d.f;
  const { W, L } = modelo;
  const comodos = pav.comodos || [];
  const aberturas = [...(pav.portas || []), ...(pav.janelas || [])];

  // pisos (leves) e móveis do layout por baixo das paredes
  for (const c of comodos) retangulo(d, c.x, c.y, c.x + c.largura, c.y + c.comprimento, 'caminho', { semTraco: true });
  // churrasqueira e fogão a lenha (no térreo): o móvel do layout que caía em cima deles sai
  const fogos = k === 0 ? (modelo.fogos || []) : [];
  const areasDosFogos = fogos.map(areaDoFogo);
  const moveis = new Map();
  if (o.layout) {
    for (const c of comodos) {
      const lista = moveisDoComodo(c, pav.portas || [], pav.janelas || [])
        .filter((m) => areasDosFogos.every((a) => m.x2 <= a.x1 || m.x1 >= a.x2 || m.y2 <= a.y1 || m.y1 >= a.y2));
      moveis.set(c.id, [...lista, ...areasDosFogos.filter((a, i) => fogos[i].comodo === String(c.id))]);
      for (const m of lista) desenharMovel(d, m);
    }
  }
  desenharFogos(d, fogos);
  for (const c of comodos) {
    if (c.bancada) retangulo(d, c.bancada.x, c.bancada.y, c.bancada.x + c.bancada.largura, c.bancada.y + c.bancada.comprimento, 'movel');
  }
  if (pav.escada) for (const l of linhasDaEscada(pav.escada)) linha(d, [[l.x1, l.y1], [l.x2, l.y2]], l.tipo === 'degrau' ? 'fina' : 'contorno');
  // paredes cheias (cortadas pelo plano da planta)
  for (const p of pav.paredes || []) {
    const furos = aberturas.filter((a) => a.parede !== undefined && pav.paredes[a.parede] === p);
    for (const t of trechosCheios(p, furos)) retangulo(d, t.x1, t.y1, t.x2, t.y2, 'corte');
  }
  // janelas e portas
  for (const j of pav.janelas || []) {
    retangulo(d, j.x1, j.y1, j.x2, j.y2, 'etiqueta');
    const hz = j.orientacao === 'h';
    const esp = hz ? j.y2 - j.y1 : j.x2 - j.x1;
    for (const t of [1 / 3, 2 / 3]) {
      if (hz) linha(d, [[j.x1, j.y1 + esp * t], [j.x2, j.y1 + esp * t]], 'fina');
      else linha(d, [[j.x1 + esp * t, j.y1], [j.x1 + esp * t, j.y2]], 'fina');
    }
  }
  for (const p of pav.portas || []) {
    const g = desenhoDaPorta(p, comodos);
    if (g) arco(d, g);
    if (p.tipo === 'portao') {
      const hz = p.orientacao === 'h';
      const m = hz ? (p.y1 + p.y2) / 2 : (p.x1 + p.x2) / 2;
      linha(d, hz ? [[p.x1, m], [p.x2, m]] : [[m, p.y1], [m, p.y2]], 'oculta');
    }
    const parede = (pav.paredes || [])[p.parede];
    if (p.principal && parede && parede.externa && parede.lado === 'frente' && !o.layout) {
      const cx = (p.x1 + p.x2) / 2;
      seta(d, cx + p.largura / 2 + 1.1 * f, L + 1.5 * f, cx + p.largura / 2 * 0.3, L + 0.25 * f, { ponta: f * 0.55 });
    }
  }
  // nomes e áreas
  for (const c of comodos) {
    const largura = c.largura * 0.9;
    let nomeC = String(c.nome || '');
    let tam = Math.max(8, Math.min(f * 0.9, Math.min(c.largura, c.comprimento) / 4.2));
    if (larguraDoTexto(nomeC, tam, 600) > largura) nomeC = abreviarNome(nomeC);
    while (tam > 7 && larguraDoTexto(nomeC, tam, 600) > largura) tam *= 0.92;
    let cx = c.x + c.largura / 2;
    let cy = c.y + c.comprimento / 2;
    if (o.layout) [cx, cy] = lugarDoNome(c, nomeC, tam, moveis.get(c.id) || [], pav.portas || []);
    texto(d, cx, cy - tam * 0.55, nomeC, { tam, peso: 600 });
    if (c.tipo !== 'escada') texto(d, cx, cy + tam * 0.75, textoDaArea(c.area), { tam: tam * 0.82, estilo: 'mudo' });
  }
  // etiquetas dos códigos (só na planta de esquadrias)
  if (!o.layout) {
    for (const item of aberturas) {
      const codigo = modelo.esquadrias.codigos[chaveDaAbertura(k, item.id)];
      if (!codigo) continue;
      const [x, y] = lugarDaEtiqueta(pav, item, W, L, f, o.cortes || []);
      etiquetaDeCodigo(d, x, y, codigo, f * 0.6);
    }
    // as linhas dos cortes, com a letra e a seta para onde o corte olha
    for (const ct of o.cortes || []) {
      const letra = ct.id[0];
      const fora = 3.6 * f;
      if (ct.eixo === 'x') {
        const x = ct.valor;
        // a linha só fora da casa e um pedaço para dentro: no meio ela passava por cima dos nomes dos cômodos
        linha(d, [[x, -fora + 0.9 * f], [x, 1.6 * f]], 'eixo');
        linha(d, [[x, L - 1.6 * f], [x, L + fora - 0.9 * f]], 'eixo');
        for (const y of [-fora, L + fora]) {
          circulo(d, x, y, f * 0.75, 'etiqueta', { preenche: true });
          texto(d, x, y, letra, { tam: f * 0.85, peso: 700, estilo: 'corteTexto' });
          seta(d, x - 0.8 * f, y, x - 2.2 * f, y, { ponta: f * 0.55 });
        }
      } else {
        const y = ct.valor;
        linha(d, [[-fora + 0.9 * f, y], [1.6 * f, y]], 'eixo');
        linha(d, [[W - 1.6 * f, y], [W + fora - 0.9 * f, y]], 'eixo');
        for (const x of [-fora, W + fora]) {
          circulo(d, x, y, f * 0.75, 'etiqueta', { preenche: true });
          texto(d, x, y, letra, { tam: f * 0.85, peso: 700, estilo: 'corteTexto' });
          seta(d, x, y - 0.8 * f, x, y - 2.2 * f, { ponta: f * 0.55 });
        }
      }
    }
  }
  // cotas totais e a frente
  cotaH(d, 0, W, -5.4 * f, metros(W), { yRef: 0 });
  cotaV(d, 0, L, -5.4 * f, metros(L), { xRef: 0 });
  texto(d, W / 2, L + 5.6 * f, 'FRENTE', { tam: f, peso: 700 });
  for (const l of legendaDosFogos(fogos)) d.notas.push(`${l.sigla}: ${l.texto}.`);
  if (o.layout) {
    d.notas.push('Móveis em símbolo, só para ter ideia do espaço: as medidas são as comuns, não as do móvel da obra.');
  } else {
    d.notas.push('Os códigos (P1, J1...) são os do quadro de esquadrias. As linhas A e B mostram onde passam os cortes.');
  }
  d.notas.push('Medidas em metros.');
  return d;
}

// ───────────────────────── planta de cobertura ─────────────────────────

/** A planta de cobertura: as faces do telhado do 3D vistas de cima. */
export function plantaDeCobertura(modelo) {
  const d = novoDesenho({ id: 'cobertura', nome: 'Planta de cobertura', tipo: 'cobertura', f: modelo.f });
  const f = d.f;
  const { W, L } = modelo;
  const t = modelo.telhado || {};
  const faces = modelo.facesDoTelhado.filter((x) => x.normal[2] > 0.05);
  const centroZ = (x) => x.pontos.reduce((s, p) => s + p[2], 0) / x.pontos.length;
  // de baixo para cima: o que fica mais alto (platibanda, cumeeira) por cima
  for (const face of faces.slice().sort((a, b) => centroZ(a) - centroZ(b) || a.ordem - b.ordem)) {
    const { estilo, cor } = estiloDaFace(face);
    area(d, face.pontos.map(([x, y]) => [x, y]), estilo, cor ? { cor } : {});
  }
  // as paredes embaixo (tracejado)
  linha(d, [[0, 0], [W, 0], [W, L], [0, L], [0, 0]], 'oculta');

  // setas de caimento (de cima para baixo) com a inclinação, em cada água
  const aguas = faces.filter((x) => x.normal[2] < 0.995 && !x.bloco && x.tipo !== 'cumeeira');
  for (const face of aguas) {
    const [nx, ny, nz] = face.normal;
    const hz = Math.hypot(nx, ny);
    if (hz < 1e-3) continue;
    const pts = face.pontos.map(([x, y]) => [x, y]);
    let a2 = 0;
    for (let i = 0; i < pts.length; i += 1) a2 += pts[i][0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * pts[i][1];
    if (Math.abs(a2) / 2 < 4 * f * f) continue;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const ux = nx / hz;
    const uy = ny / hz;
    const comp = Math.min(3 * f, 120);
    seta(d, cx - ux * comp / 2, cy - uy * comp / 2, cx + ux * comp / 2, cy + uy * comp / 2, { ponta: f * 0.6 });
    const ang = Math.abs(uy) > Math.abs(ux) ? -90 : 0;
    texto(d, cx - uy * 0.9 * f, cy + ux * 0.9 * f, textoDaInclinacao(hz / nz), { tam: f * 0.8, peso: 700, girar: ang });
  }
  // a cumeeira: a peça do 3D (a linha do meio, com o nome)
  const cumeeira = modelo.facesDoTelhado.filter((x) => x.tipo === 'cumeeira' && x.normal[2] > 0.9);
  for (const face of cumeeira) {
    const xs = face.pontos.map((p) => p[0]);
    const ys = face.pontos.map((p) => p[1]);
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const porY = y2 - y1 >= x2 - x1;
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    if (porY) {
      linha(d, [[cx, y1], [cx, y2]], 'forte');
      texto(d, cx + 0.8 * f, y1 + Math.min(L * 0.18, 4 * f), 'cumeeira', { tam: f * 0.75, girar: -90, estilo: 'mudo' });
    } else {
      linha(d, [[x1, cy], [x2, cy]], 'forte');
      texto(d, x1 + Math.min(W * 0.18, 4 * f), cy - 0.8 * f, 'cumeeira', { tam: f * 0.75, estilo: 'mudo' });
    }
  }
  // a calha: na água única, na beira baixa; na laje, por dentro da platibanda do fundo
  let calha = false;
  if (t.forma === 'uma-agua' && aguas.length) {
    const face = aguas[0];
    const zMin = Math.min(...face.pontos.map((p) => p[2]));
    const baixos = face.pontos.filter((p) => p[2] <= zMin + 0.5);
    if (baixos.length >= 2) {
      linha(d, baixos.map(([x, y]) => [x, y]), 'calha');
      const [x, y] = baixos[0];
      texto(d, x + (baixos[1][0] - x) / 2, y + (Math.abs(baixos[1][1] - y) < 1 ? (y > L / 2 ? 1 : -1) * 1.1 * f : 0), 'calha', { tam: f * 0.75, estilo: 'mudo' });
      calha = true;
    }
  } else if (t.forma === 'laje-plana') {
    const e = 15;
    linha(d, [[e + 10, e + 10], [W - e - 10, e + 10]], 'calha');
    texto(d, W / 2, e + 10 + 1.2 * f, 'calha', { tam: f * 0.75, estilo: 'mudo' });
    for (const x of [W * 0.3, W * 0.7]) seta(d, x, L * 0.65, x, L * 0.3, { ponta: f * 0.6 });
    texto(d, W / 2, L * 0.5, 'caimento para a calha', { tam: f * 0.8, peso: 600 });
    calha = true;
  }
  // cotas: o telhado inteiro (com o beiral) e o beiral
  const k = modelo.caixaDoTelhado;
  cotaH(d, k.x1, k.x2, k.y1 - 3 * f, metros(k.x2 - k.x1), { yRef: k.y1 });
  cotaV(d, k.y1, k.y2, k.x1 - 3 * f, metros(k.y2 - k.y1), { xRef: k.x1 });
  if (k.y2 - L > 5) cotaV(d, L, k.y2, k.x2 + 1.6 * f, metros(k.y2 - L), { xRef: W });
  texto(d, W / 2, k.y2 + 3.4 * f, 'FRENTE', { tam: f, peso: 700 });

  const nomeDaForma = { 'duas-aguas': 'duas águas', 'uma-agua': 'uma água', 'quatro-aguas': 'quatro águas', 'laje-plana': 'laje plana' }[t.forma] || 'telhado';
  d.notas.push(`Cobertura: ${nomeDaForma}${t.forma !== 'laje-plana' && t.inclinacao ? `, inclinação ${textoDaInclinacao(t.inclinacao)}` : ''}${t.presumido ? ' (o que o app supôs, como no 3D)' : ''}.`);
  if (k.y2 - L > 5) d.notas.push(`Beiral de ${metros(k.y2 - L)} em volta (o do 3D).`);
  if (!calha) d.notas.push('Sem calha no desenho: a água cai pelo beiral. Com a casa encostada na divisa, o lado da divisa pede calha.');
  d.notas.push('Medidas em metros.');
  return d;
}

// ───────────────────────── implantação ─────────────────────────

/** A implantação: o lote (com as medidas do terreno da obra), a casa, os afastamentos e o acesso. */
export function implantacao(modelo, o = {}) {
  const d = novoDesenho({ id: 'implantacao', nome: 'Implantação', tipo: 'implantacao', f: modelo.f });
  const f = d.f;
  const { W, L } = modelo;
  const lote = modelo.lote && modelo.lote.doTerreno ? modelo.lote : null;
  if (lote) {
    retangulo(d, lote.x1, lote.y1, lote.x2, lote.y2, 'lote');
    // o que o 3D pôs no lote e se vê de cima: caminho, calçada, piscina, deck
    for (const p of modelo.paisagismo || []) {
      if (!['caminho', 'calcada', 'deck', 'piscina', 'agua'].includes(p.tipo) && p.material !== 'agua') continue;
      const k = p.caixa;
      if (!k) continue;
      const x1 = Math.max(lote.x1, k.x1);
      const x2 = Math.min(lote.x2, k.x2);
      const y1 = Math.max(lote.y1, k.y1);
      const y2 = Math.min(lote.y2, k.y2);
      if (x2 - x1 < 5 || y2 - y1 < 5) continue;
      retangulo(d, x1, y1, x2, y2, p.material === 'agua' || p.tipo === 'agua' ? 'agua' : 'caminho');
    }
  }
  // o telhado (tracejado, com o beiral) e a casa
  const k = modelo.caixaDoTelhado;
  retangulo(d, 0, 0, W, L, 'casa');
  linha(d, [[k.x1, k.y1], [k.x2, k.y1], [k.x2, k.y2], [k.x1, k.y2], [k.x1, k.y1]], 'oculta');
  const areaConstruida = modelo.opcao.quadroDeAreas && modelo.opcao.quadroDeAreas.areaConstruida;
  texto(d, W / 2, L / 2 - 0.6 * f, o.nomeDaCasa || (modelo.ehGalpao ? 'Galpão' : 'Casa'), { tam: f, peso: 700 });
  texto(d, W / 2, L / 2 + 0.8 * f, `${metros(W)} × ${metros(L)}${modelo.pavimentos.length > 1 ? ` · ${modelo.pavimentos.length} pavimentos` : ''}`, { tam: f * 0.75, estilo: 'mudo' });
  // o acesso: pela porta principal (ou portão)
  const terreo = modelo.pavimentos[0];
  const principal = (terreo.portas || []).find((p) => p.principal) || (terreo.portas || [])[0];
  const frente = lote ? lote.y2 : L + 4 * f;
  if (principal) {
    const p = (terreo.paredes || [])[principal.parede];
    const cx = (principal.x1 + principal.x2) / 2;
    const cy = (principal.y1 + principal.y2) / 2;
    if (!p || p.lado === 'frente') {
      seta(d, cx, frente + 1.6 * f, cx, L + 0.3 * f, { ponta: f * 0.7 });
      texto(d, cx + 0.6 * f, frente + 1.2 * f, 'acesso', { tam: f * 0.8, ancora: 'start', peso: 600 });
    } else if (p.lado === 'esquerda' || p.lado === 'direita') {
      const fora = p.lado === 'esquerda' ? -3 * f : W + 3 * f;
      const perto = p.lado === 'esquerda' ? -0.3 * f : W + 0.3 * f;
      seta(d, fora, cy, perto, cy, { ponta: f * 0.7 });
      texto(d, fora, cy - 0.9 * f, 'acesso', { tam: f * 0.8, peso: 600 });
    } else {
      seta(d, cx, -3 * f, cx, -0.3 * f, { ponta: f * 0.7 });
      texto(d, cx + 0.6 * f, -2.6 * f, 'acesso', { tam: f * 0.8, ancora: 'start', peso: 600 });
    }
  }
  if (lote) {
    // os afastamentos (do lote até a parede de fora) e as medidas do lote
    const meioY = L / 2;
    // as cotas da frente e do fundo na faixa do lado direito (no meio do lote passavam por cima da vaga e do caminho)
    const meioX = lote.x2 - W >= 1.6 * f ? (W + lote.x2) / 2 : W * 0.78;
    cotaV(d, L, lote.y2, meioX, metros(lote.y2 - L));
    cotaV(d, lote.y1, 0, meioX, metros(-lote.y1));
    cotaH(d, lote.x1, 0, meioY, metros(-lote.x1));
    cotaH(d, W, lote.x2, meioY, metros(lote.x2 - W));
    cotaH(d, lote.x1, lote.x2, lote.y2 + 4.2 * f, `lote ${metros(lote.x2 - lote.x1)}`, { yRef: lote.y2 });
    cotaV(d, lote.y1, lote.y2, lote.x1 - 2.4 * f, `lote ${metros(lote.y2 - lote.y1)}`, { xRef: lote.x1 });
    texto(d, (lote.x1 + lote.x2) / 2, lote.y2 + 6.2 * f, 'FRENTE DO LOTE', { tam: f, peso: 700 });
    d.notas.push(`Lote de ${metros(lote.x2 - lote.x1)} × ${metros(lote.y2 - lote.y1)} m (as medidas do terreno da obra).`);
    d.notas.push('Posição da casa no lote: a do 3D (no meio da largura). Os afastamentos saem dessa posição: confira no terreno.');
  } else {
    cotaH(d, 0, W, -3 * f, metros(W), { yRef: 0 });
    cotaV(d, 0, L, -3 * f, metros(L), { xRef: 0 });
    texto(d, W / 2, L + 7 * f, 'FRENTE', { tam: f, peso: 700 });
    d.notas.push('Sem as medidas do terreno na obra: o lote e os afastamentos não aparecem.');
  }
  if (areaConstruida > 0) d.notas.push(`Área construída: ${textoDaArea(areaConstruida)}${lote ? `; lote: ${textoDaArea(Math.round(((lote.x2 - lote.x1) * (lote.y2 - lote.y1)) / 1000) / 10)}` : ''}.`);
  d.notas.push('Norte: não informado na obra (o desenho não mostra).');
  d.notas.push('Medidas em metros.');
  return d;
}

// ───────────────────────── quadro de esquadrias ─────────────────────────

/** O quadro de esquadrias como desenho (tabela com a vista de cada uma). Sem escala. */
export function desenhoDoQuadro(modelo) {
  const d = novoDesenho({ id: 'esquadrias', nome: 'Quadro de esquadrias', tipo: 'esquadrias', f: modelo.f, escala: false });
  const f = d.f;
  const q = modelo.esquadrias;
  const varios = modelo.pavimentos.length > 1;
  const tam = f * 0.8;
  const maiorAltura = Math.max(210, ...q.linhas.map((l) => l.altura + (l.peitoril || 0)));
  const esc = (2.6 * f) / maiorAltura; // a vista de cada esquadria: a maior cabe em 2,6 letras
  const colunas = [
    { rotulo: 'Código', w: 4.2 * f },
    { rotulo: 'Vista', w: Math.max(4.5 * f, ...q.linhas.map((l) => l.largura * esc + 1.2 * f)) },
    { rotulo: 'Tipo', w: 8.5 * f },
    { rotulo: 'Largura × altura', w: 8.6 * f },
    { rotulo: 'Peitoril', w: 4.8 * f },
    { rotulo: 'Qtd.', w: 3.2 * f },
    { rotulo: varios ? 'Onde (pavimento)' : 'Onde', w: 15 * f },
  ];
  const x0 = 0;
  const xs = [x0];
  for (const c of colunas) xs.push(xs[xs.length - 1] + c.w);
  const larguraTotal = xs[xs.length - 1];
  const alturaCab = 1.9 * f;
  let y = 0;
  retangulo(d, x0, y, larguraTotal, y + alturaCab, 'cabecalho');
  colunas.forEach((c, i) => texto(d, xs[i] + 0.5 * f, y + alturaCab / 2, c.rotulo, { tam: tam * 0.95, ancora: 'start', peso: 700 }));
  y += alturaCab;
  const porLinha = Math.max(12, Math.floor((colunas[6].w - f) / (tam * 0.56)));
  for (const l of q.linhas) {
    const onde = `${l.comodos.join(', ') || '—'}${varios ? ` (${l.pavimentos.join(', ')})` : ''}`;
    const linhasOnde = quebrarLinhas(onde, porLinha);
    const vistaAlt = (l.altura + (l.peitoril || 0)) * esc;
    const alt = Math.max(1.9 * f, linhasOnde.length * 1.2 * tam + 0.8 * f, vistaAlt + 1.2 * f);
    retangulo(d, x0, y, larguraTotal, y + alt, 'etiqueta');
    const meio = y + alt / 2;
    etiquetaDeCodigo(d, xs[0] + colunas[0].w / 2, meio, l.codigo, tam);
    // a vista (na mesma escala para todas), apoiada no piso da linha
    const piso = y + alt - 0.6 * f;
    const vx = xs[1] + (colunas[1].w - l.largura * esc) / 2;
    linha(d, [[xs[1] + 0.3 * f, piso], [xs[2] - 0.3 * f, piso]], 'fundo');
    desenharVao(d, { h1: vx, h2: vx + l.largura * esc, z1: (l.peitoril || 0) * esc - piso, z2: (l.altura + (l.peitoril || 0)) * esc - piso }, l.tipo);
    texto(d, xs[2] + 0.5 * f, meio, l.nome, { tam, ancora: 'start' });
    texto(d, xs[3] + 0.5 * f, meio, `${metros(l.largura)} × ${metros(l.altura)}`, { tam, ancora: 'start' });
    texto(d, xs[4] + 0.5 * f, meio, l.peitoril === null ? '—' : metros(l.peitoril), { tam, ancora: 'start' });
    texto(d, xs[5] + 0.5 * f, meio, String(l.quantidade), { tam, ancora: 'start', peso: 700 });
    const y0 = meio - ((linhasOnde.length - 1) * 1.2 * tam) / 2;
    linhasOnde.forEach((t, i) => texto(d, xs[6] + 0.5 * f, y0 + i * 1.2 * tam, t, { tam, ancora: 'start' }));
    y += alt;
  }
  for (const x of xs) linha(d, [[x, 0], [x, y]], 'fina');
  const portas = q.linhas.filter((l) => l.tipo === 'porta' || l.tipo === 'portao').reduce((s, l) => s + l.quantidade, 0);
  const janelas = q.linhas.filter((l) => l.tipo === 'janela' || l.tipo === 'alta').reduce((s, l) => s + l.quantidade, 0);
  texto(d, x0, y + 1.4 * f, `Total: ${portas} ${portas === 1 ? 'porta' : 'portas'} e ${janelas} ${janelas === 1 ? 'janela' : 'janelas'}${q.passagens ? `; ${q.passagens} ${q.passagens === 1 ? 'passagem' : 'passagens'} sem porta (vão livre)` : ''}.`, { tam, ancora: 'start', peso: 600 });
  // a churrasqueira e o fogão a lenha: não são esquadria, mas o quadro diz que estão na planta (com a chaminé)
  const fogos = modelo.fogos || [];
  if (fogos.length) {
    let yf = y + 3.1 * f;
    texto(d, x0, yf, 'Na planta também:', { tam, ancora: 'start', peso: 700 });
    for (const l of legendaDosFogos(fogos)) {
      for (const [i, t] of quebrarLinhas(`${l.sigla}: ${l.texto}.`, Math.max(30, Math.floor(larguraTotal / (tam * 0.56)))).entries()) {
        yf += 1.25 * tam;
        texto(d, x0 + (i ? 1.2 * f : 0), yf, t, { tam, ancora: 'start' });
      }
    }
  }
  texto(d, larguraTotal / 2, -1.6 * f, 'QUADRO DE ESQUADRIAS', { tam: f * 1.05, peso: 700 });
  d.notas.push('Medidas do vão em metros (largura × altura); peitoril: do piso até a janela. As alturas são as do 3D.');
  d.notas.push('Material, modelo e acabamento das esquadrias: a definir.');
  return d;
}

// ───────────────────────── o jogo inteiro ─────────────────────────

/**
 * Todos os desenhos do estudo, na ordem da prancha.
 * @param {object} modelo modeloDoEstudo
 * @param {{layout?: boolean}} [o] layout: false tira a planta com layout
 * @returns {object[]} os desenhos (com `caixa`)
 */
export function desenhosDoEstudo(modelo, o = {}) {
  if (!modelo) return [];
  const cortes = escolherCortes(modelo);
  const lista = [];
  modelo.pavimentos.forEach((_, k) => lista.push(plantaDoPavimento(modelo, k, { cortes })));
  for (const x of FACHADAS) lista.push(fachada(modelo, x.lado));
  for (const c of cortes) lista.push(corte(modelo, c));
  lista.push(plantaDeCobertura(modelo));
  lista.push(implantacao(modelo));
  lista.push(desenhoDoQuadro(modelo));
  if (o.layout !== false) modelo.pavimentos.forEach((_, k) => lista.push(plantaDoPavimento(modelo, k, { layout: true })));
  for (const d of lista) d.caixa = caixaDoDesenho(d);
  return lista;
}

// ───────────────────────── SVG ─────────────────────────

const n1 = (v) => {
  const x = Math.round(Number(v) * 10) / 10;
  return Number.isFinite(x) ? String(x) : '0';
};

function caminho(pts) {
  return `M ${pts.map(([x, y]) => `${n1(x)} ${n1(y)}`).join(' L ')} Z`;
}

/** As linhas do carimbo: [texto, tamanho relativo, peso]. */
export function linhasDoCarimbo(d, o = {}) {
  const escala = d.escala === false ? 'sem escala' : (o.escalaTexto || 'sem escala');
  const linhas = [
    [o.obra ? String(o.obra) : 'Obra', 1, 700],
    [d.nome, 0.95, 600],
    [`Data: ${o.data || '—'} · Escala: ${escala}`, 0.8, 400],
    [AVISO_DOS_DESENHOS, 0.8, 700],
  ];
  for (const nota of d.notas || []) if (nota !== TEXTO_DO_ESTUDO) linhas.push([nota, 0.72, 400]);
  if (d.estudo || (d.notas || []).includes(TEXTO_DO_ESTUDO)) linhas.push([TEXTO_DO_ESTUDO, 0.75, 700]);
  return linhas;
}

/**
 * O desenho em SVG (viewBox em cm), com o carimbo embaixo. Papel branco nos dois temas (é uma folha).
 * @param {object} d um desenho de desenhosDoEstudo
 * @param {{obra?: string, data?: string, escalaTexto?: string}} [o]
 * @returns {string}
 */
export function svgDoDesenho(d, o = {}) {
  const f = d.f;
  const fino = f / 12;
  const k = d.caixa || caixaDoDesenho(d);
  const m = 1.6 * f;
  const largura = Math.max(k.x2 - k.x1 + 2 * m, 34 * f);
  const x0 = k.x1 - m - Math.max(0, (largura - (k.x2 - k.x1 + 2 * m)) / 2);
  const partes = [];
  const estiloDe = (nome) => ESTILOS_DO_DESENHO[nome] || ESTILOS_DO_DESENHO.contorno;
  const traco = (s, e) => {
    if (e && e.semTraco) return 'stroke="none"';
    if (!s.traco) return 'stroke="none"';
    const tr = s.tracejado ? ` stroke-dasharray="${s.tracejado.map((v) => n1(v * fino)).join(' ')}"` : (e && e.tracejado ? ` stroke-dasharray="${n1(fino * 4)} ${n1(fino * 3)}"` : '');
    return `stroke="${s.traco}" stroke-width="${n1(s.largura * fino)}" stroke-linejoin="round" stroke-linecap="round"${tr}`;
  };
  for (const e of d.elementos) {
    const s = estiloDe(e.estilo);
    if (e.t === 'linha') {
      partes.push(`<polyline points="${e.pts.map(([x, y]) => `${n1(x)},${n1(y)}`).join(' ')}" fill="none" ${traco(s, e)}/>`);
    } else if (e.t === 'area') {
      const fill = e.cor || s.preenche || 'none';
      const dd = [caminho(e.pts), ...(e.buracos || []).map(caminho)].join(' ');
      partes.push(`<path d="${dd}" fill-rule="evenodd" fill="${fill}" ${traco(s, e)}/>`);
    } else if (e.t === 'circulo') {
      partes.push(`<circle cx="${n1(e.x)}" cy="${n1(e.y)}" r="${n1(e.r)}" fill="${e.preenche ? (s.preenche || '#ffffff') : 'none'}" ${traco(s, e)}/>`);
    } else if (e.t === 'texto') {
      const cor = (ESTILOS_DO_DESENHO[e.estilo] && ESTILOS_DO_DESENHO[e.estilo].cor) || '#1d2130';
      const girar = e.girar ? ` transform="rotate(${n1(e.girar)} ${n1(e.x)} ${n1(e.y)})"` : '';
      partes.push(`<text x="${n1(e.x)}" y="${n1(e.y)}" font-size="${n1(e.tam)}" text-anchor="${e.ancora}" dominant-baseline="middle"${e.peso >= 600 ? ` font-weight="${e.peso}"` : ''} fill="${cor}"${girar}>${escaparSvg(e.texto)}</text>`);
    }
  }
  // o carimbo, embaixo do desenho
  const linhasCarimbo = linhasDoCarimbo(d, o);
  const porLinha = (rel) => Math.max(20, Math.floor((largura - 2 * f) / (0.56 * f * rel)));
  const quebradas = linhasCarimbo.flatMap(([t, rel, peso]) => quebrarLinhas(t, porLinha(rel)).map((l) => [l, rel, peso]));
  const passo = 1.3 * f;
  let yc = k.y2 + m + 0.6 * f;
  const topoCarimbo = yc;
  const carimbo = [];
  yc += 1.1 * f;
  for (const [t, rel, peso] of quebradas) {
    carimbo.push(`<text x="${n1(x0 + f)}" y="${n1(yc)}" font-size="${n1(f * rel)}" dominant-baseline="middle"${peso >= 600 ? ` font-weight="${peso}"` : ''} fill="#1d2130">${escaparSvg(t)}</text>`);
    yc += passo * Math.max(0.85, rel);
  }
  const alturaCarimbo = yc - topoCarimbo + 0.2 * f;
  const vb = [x0, k.y1 - m, largura, topoCarimbo + alturaCarimbo + 0.6 * f - (k.y1 - m)];
  const rotulo = `${d.nome}${o.obra ? ` · ${o.obra}` : ''}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(n1).join(' ')}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escaparSvg(rotulo)}" class="desenho desenho-${escaparSvg(d.tipo)}" data-desenho="${escaparSvg(d.id)}" font-family="system-ui, sans-serif">`
    + `<title>${escaparSvg(rotulo)}</title>`
    + `<rect x="${n1(vb[0])}" y="${n1(vb[1])}" width="${n1(vb[2])}" height="${n1(vb[3])}" fill="#ffffff"/>`
    + `<g class="desenho-pecas">${partes.join('')}</g>`
    + `<rect x="${n1(x0 + 0.4 * f)}" y="${n1(topoCarimbo)}" width="${n1(largura - 0.8 * f)}" height="${n1(alturaCarimbo)}" fill="none" stroke="#1d2130" stroke-width="${n1(fino * 1.4)}" class="desenho-carimbo"/>`
    + `<g class="desenho-carimbo">${carimbo.join('')}</g>`
    + '</svg>';
}

// ───────────────────────── DXF ─────────────────────────

/** O nome da camada do desenho no DXF ("FACHADA-FRENTE", "CORTE-AA", "PLANTA-0"). */
export function camadaDoDesenho(d) {
  return textoAscii(d.id).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'DESENHO';
}

/**
 * Os desenhos num DXF só (R12, em metros), um ao lado do outro, cada um na camada dele (os textos e as cotas em
 * <CAMADA>-TEXTO e <CAMADA>-COTA). O carimbo de cada um vai embaixo, na camada CARIMBO.
 * @param {object[]} lista desenhosDoEstudo
 * @param {{obra?: string, data?: string}} [o]
 * @returns {string}
 */
export function dxfDosDesenhos(lista, o = {}) {
  const ent = new Escritor();
  const camadas = [['0', 7], ['CARIMBO', 8]];
  const cores = [7, 3, 5, 1, 6, 4, 2, 30, 140, 200, 40, 160];
  let deslocamento = 0;
  let ext = { x1: 0, y1: 0, x2: 1, y2: 1 };
  lista.forEach((d, i) => {
    const base = camadaDoDesenho(d);
    const cor = cores[i % cores.length];
    camadas.push([base, cor], [`${base}-TEXTO`, 7], [`${base}-COTA`, 1]);
    const k = d.caixa || caixaDoDesenho(d);
    const X = (x) => (x - k.x1) / 100 + deslocamento;
    const Y = (y) => (k.y2 - y) / 100;
    for (const e of d.elementos) {
      const camada = e.t === 'texto' ? `${base}-TEXTO` : (e.estilo === 'cota' ? `${base}-COTA` : base);
      if (e.t === 'linha') ent.polilinha(camada, e.pts.map(([x, y]) => [X(x), Y(y)]));
      else if (e.t === 'area') {
        ent.poligono(camada, e.pts.map(([x, y]) => [X(x), Y(y)]));
        for (const b of e.buracos || []) ent.poligono(camada, b.map(([x, y]) => [X(x), Y(y)]));
      } else if (e.t === 'circulo') ent.circulo(camada, X(e.x), Y(e.y), e.r / 100);
      else if (e.t === 'texto') {
        const alt = Math.max(0.05, e.tam / 100 * 0.8);
        const largura = larguraDoTexto(textoAscii(e.texto), alt * 100) / 100;
        // o texto do CAD apoia na linha de base, à esquerda: acerta o meio e a âncora
        const dx = e.girar ? 0 : (e.ancora === 'middle' ? -largura / 2 : (e.ancora === 'end' ? -largura : 0));
        const dy = e.girar ? 0 : -alt / 2;
        if (e.girar) ent.texto(camada, X(e.x) + alt / 2, Y(e.y) - largura / 2, alt, e.texto, { girar: -e.girar });
        else ent.texto(camada, X(e.x) + dx, Y(e.y) + dy, alt, e.texto);
      }
    }
    // o carimbo embaixo
    const linhas = linhasDoCarimbo(d, o).flatMap(([t, rel]) => quebrarLinhas(textoAscii(t), 90).map((l) => [l, rel]));
    let y = -1;
    for (const [t, rel] of linhas) {
      ent.texto('CARIMBO', deslocamento, y, 0.18 * rel, t);
      y -= 0.32;
    }
    const largura = (k.x2 - k.x1) / 100;
    ent.retangulo('CARIMBO', deslocamento - 0.2, y + 0.05, deslocamento + Math.max(largura, 9), -0.6);
    ext = { x1: Math.min(ext.x1, deslocamento - 0.5), y1: Math.min(ext.y1, y - 0.5), x2: deslocamento + Math.max(largura, 9) + 0.5, y2: Math.max(ext.y2, (k.y2 - k.y1) / 100 + 0.5) };
    deslocamento += Math.max(largura, 9) + 4;
  });
  return arquivoDxf({ camadas, entidades: ent, ext });
}

/** Os desenhos do DXF: as fachadas, os cortes, a cobertura e a implantação (a tabela e as plantas ficam no PDF). */
export function desenhosParaDxf(lista) {
  return (lista || []).filter((d) => ['fachada', 'corte', 'cobertura', 'implantacao'].includes(d.tipo));
}

/** O nome do arquivo: só "desenhos", o desenho (no SVG) e a data. Nunca nome de pessoa nem da obra. */
export function nomeDoArquivoDosDesenhos(tipo, o = {}) {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(o.dia || '')) ? o.dia : '';
  const qual = o.desenho ? String(o.desenho).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : '';
  return ['desenhos-do-estudo', qual, dia].filter(Boolean).join('-') + `.${tipo}`;
}

// Para os testes: a altura dos vãos é a do 3D.
export { alturaDoVao };
