// Fachadas do estudo (parte 3 do 3D): frente, fundos e as duas laterais, em vista ortogonal.
//
// Do mesmo modelo do 3D (js/nucleo/desenhos-base.js, modeloDoEstudo): as paredes de fora e os vãos são os da planta
// escolhida, com as alturas que o 3D usa (alturaDoVao); o telhado são as MESMAS faces que o 3D desenha (as que olham
// para quem vê, da mais longe para a mais perto). No galpão, a estrutura metálica que fica acima do fechamento também.
// Tem a linha do chão, os vãos com o código do quadro de esquadrias, as cotas de altura (piso, topo das paredes,
// cumeeira e a altura total) e a largura.
//
// Regra pura: monta as peças do desenho (centímetros; y para baixo: y = −z).

import { metros } from './planta.js';
import { abreviarNome } from './planta-svg.js';
import { alturaDoVao, chaveDaAbertura, tipoDaEsquadria } from './esquadrias.js';
import {
  CHAO, aberturasDaParede, area, cotaH, cotaV, estiloDaFace, facesNaVista, linha, marcaDeNivel, novoDesenho, paredesDoLado,
  pontosDoRetangulo, retangulo, texto, textoDoNivel, vistaDoLado, circulo,
} from './desenhos-base.js';

/** As quatro fachadas, na ordem das folhas. */
export const FACHADAS = Object.freeze([
  Object.freeze({ id: 'fachada-frente', lado: 'frente', nome: 'Fachada da frente' }),
  Object.freeze({ id: 'fachada-fundos', lado: 'fundo', nome: 'Fachada dos fundos' }),
  Object.freeze({ id: 'fachada-esquerda', lado: 'esquerda', nome: 'Fachada lateral esquerda' }),
  Object.freeze({ id: 'fachada-direita', lado: 'direita', nome: 'Fachada lateral direita' }),
]);

/**
 * Um vão visto de fora (ou de dentro, no corte): a caixa no desenho [h1, h2] × [−z2, −z1] e o desenho da esquadria.
 * @param {object} d o desenho
 * @param {{h1: number, h2: number, z1: number, z2: number}} v
 * @param {string|null} tipo tipoDaEsquadria (null: passagem sem folha)
 * @param {{codigo?: string, fundo?: boolean}} [o] fundo: traço cinza (o vão visto ao fundo, no corte)
 */
export function desenharVao(d, v, tipo, o = {}) {
  const f = d.f;
  const [x1, x2, y1, y2] = [v.h1, v.h2, -v.z2, -v.z1];
  const w = x2 - x1;
  const hgt = y2 - y1;
  const marco = Math.min(5, w / 6, hgt / 6);
  const fina = o.fundo ? 'fundo' : 'fina';
  if (!tipo) {
    retangulo(d, x1, y1, x2, y2, o.fundo ? 'fundoVao' : 'vao');
  } else if (tipo === 'porta') {
    retangulo(d, x1, y1, x2, y2, o.fundo ? 'fundoVao' : 'porta');
    retangulo(d, x1 + marco, y1 + marco, x2 - marco, y2, o.fundo ? 'fundoVao' : 'porta');
    if (!o.fundo) circulo(d, x2 - marco - Math.min(10, w * 0.12), y1 + hgt * 0.52, Math.max(1.5, f * 0.12), 'fina');
  } else if (tipo === 'portao') {
    retangulo(d, x1, y1, x2, y2, o.fundo ? 'fundoVao' : 'portao');
    const passo = Math.max(15, Math.min(30, hgt / 12));
    for (let y = y1 + passo; y < y2 - passo / 2; y += passo) linha(d, [[x1 + marco, y], [x2 - marco, y]], fina);
  } else {
    // janela: o vidro, o marco e a divisão das folhas; o peitoril um pouco para fora
    retangulo(d, x1, y1, x2, y2, o.fundo ? 'fundoVao' : 'vidro');
    retangulo(d, x1 + marco, y1 + marco, x2 - marco, y2 - marco, o.fundo ? 'fundoVao' : 'vidro');
    if (w >= 90) linha(d, [[(x1 + x2) / 2, y1 + marco], [(x1 + x2) / 2, y2 - marco]], fina);
    if (!o.fundo) linha(d, [[x1 - 4, y2 + 2], [x2 + 4, y2 + 2]], 'contorno');
  }
  if (o.codigo && !o.fundo) {
    const tam = Math.min(f * 0.62, hgt * 0.3, (w / Math.max(2, o.codigo.length)) * 1.3);
    if (tam >= 6) texto(d, (x1 + x2) / 2, y1 + marco + tam * 0.9, o.codigo, { tam, peso: 700 });
  }
}

/**
 * As faces da chaminé (churrasqueira e fogão a lenha) para uma vista de fora: `acima`, o trecho acima do telhado
 * (vai junto com as faces do telhado); `porFora`, o trecho que sobe por fora da parede, quando quem olha o vê (fora
 * do contorno da casa na largura do desenho ou na frente da parede do lado de quem olha).
 * @param {object} modelo modeloDoEstudo
 * @param {object} vista vistaDoLado
 */
export function facesDaChamineNaVista(modelo, vista) {
  const faces = modelo.facesDosFogos || [];
  const acima = faces.filter((fc) => fc.camada === 'cobertura');
  const { W, L } = modelo;
  const porFora = [];
  const pecas = new Map();
  for (const fc of faces) {
    if (fc.camada === 'cobertura' || !fc.caixa) continue;
    const c = fc.caixa;
    const fora = c.x2 <= 0.5 || c.x1 >= W - 0.5 || c.y2 <= 0.5 || c.y1 >= L - 0.5;
    if (!fora) continue;
    const ha = vista.h(c.x1, c.y1);
    const hb = vista.h(c.x2, c.y2);
    const foraDaLargura = Math.max(ha, hb) <= 0.5 || Math.min(ha, hb) >= vista.largura - 0.5;
    const naFrente = vista.lado === 'frente' ? c.y1 >= L - 0.5 : vista.lado === 'fundo' ? c.y2 <= 0.5
      : vista.lado === 'direita' ? c.x1 >= W - 0.5 : c.x2 <= 0.5;
    if (!foraDaLargura && !naFrente) continue;
    if (!pecas.has(fc.caixa)) pecas.set(fc.caixa, []);
    pecas.get(fc.caixa).push(fc);
  }
  for (const lista of pecas.values()) porFora.push(...facesNaVista(lista, vista));
  return { porFora, acima };
}

/**
 * A fachada de um lado.
 * @param {object} modelo modeloDoEstudo
 * @param {'frente'|'fundo'|'esquerda'|'direita'} lado
 * @returns {object} o desenho
 */
export function fachada(modelo, lado) {
  const info = FACHADAS.find((x) => x.lado === lado) || FACHADAS[0];
  const d = novoDesenho({ id: info.id, nome: info.nome, tipo: 'fachada', f: modelo.f });
  const f = d.f;
  const vista = vistaDoLado(info.lado, modelo.W, modelo.L);
  const Wv = vista.largura;
  const { pe, laje } = modelo;
  const ultimo = modelo.pavimentos.length - 1;

  // a estrutura metálica (galpão) primeiro: as paredes e a telha cobrem o que fica atrás delas
  for (const face of facesNaVista(modelo.metal, vista)) area(d, face.pts, 'fundoParede');

  // a base embaixo do piso e as paredes de cada pavimento (com os vãos abertos)
  retangulo(d, 0, 0, Wv, -CHAO, 'base');
  const codigos = modelo.esquadrias.codigos;
  for (const pav of modelo.pavimentos) {
    const vaos = [];
    for (const { parede, idx } of paredesDoLado({ pavimentos: [pav] }, info.lado)) {
      for (const { item, qual } of aberturasDaParede(pav, idx)) {
        const z = alturaDoVao(item, qual, pe);
        if (!z) continue;
        const ha = parede.orientacao === 'h' ? vista.h(item.x1, item.y1) : vista.h(item.x1, item.y1);
        const hb = parede.orientacao === 'h' ? vista.h(item.x2, item.y1) : vista.h(item.x1, item.y2);
        vaos.push({
          h1: Math.min(ha, hb), h2: Math.max(ha, hb), z1: pav.z0 + z.z1, z2: pav.z0 + z.z2,
          tipo: tipoDaEsquadria(item, qual), codigo: codigos[chaveDaAbertura(pav.indice, item.id)] || '',
        });
      }
    }
    retangulo(d, 0, -pav.z0, Wv, -(pav.z0 + pe), 'parede', {
      buracos: vaos.map((v) => pontosDoRetangulo(v.h1, -v.z2, v.h2, -v.z1)),
    });
    if (pav.indice < ultimo) retangulo(d, 0, -(pav.z0 + pe), Wv, -(pav.z0 + pe + laje), 'faixa');
    for (const v of vaos) desenharVao(d, v, v.tipo, { codigo: v.codigo });
  }

  // a chaminé que sobe por fora da parede (sobrado): aparece quando não fica escondida atrás da casa
  const { porFora, acima } = facesDaChamineNaVista(modelo, vista);
  for (const face of porFora) {
    const { estilo, cor } = estiloDaFace(face);
    area(d, face.pts, estilo, cor ? { cor } : {});
  }

  // o telhado: as faces do 3D que olham para cá, da mais longe para a mais perto (com a chaminé acima do telhado
  // junto: a que fica atrás da cumeeira some atrás da telha)
  for (const face of facesNaVista([...modelo.facesDoTelhado, ...acima], vista)) {
    const { estilo, cor } = estiloDaFace(face);
    area(d, face.pts, estilo, cor ? { cor } : {});
  }

  // o chão
  const xs = [0, Wv];
  for (const face of modelo.facesDoTelhado) for (const [x, y] of face.pontos) xs.push(vista.h(x, y));
  const hMin = Math.min(...xs);
  const hMax = Math.max(...xs);
  linha(d, [[hMin - 2 * f, -CHAO], [hMax + 2 * f, -CHAO]], 'terreno');

  // cotas: a largura embaixo; as alturas à direita (piso, topo das paredes de cada pavimento, cumeeira) e a total
  const yChao = -CHAO;
  cotaH(d, 0, Wv, yChao + 2.4 * f, metros(Wv), { yRef: yChao });
  const niveis = [0];
  for (const pav of modelo.pavimentos) {
    niveis.push(pav.z0 + pe);
    if (pav.indice < ultimo) niveis.push(pav.z0 + pe + laje);
  }
  const topo = modelo.cumeeira;
  if (topo > niveis[niveis.length - 1] + 1) niveis.push(topo);
  const xc = hMax + 2.2 * f;
  for (let i = 0; i + 1 < niveis.length; i += 1) cotaV(d, -niveis[i], -niveis[i + 1], xc, metros(niveis[i + 1] - niveis[i]), { xRef: Wv });
  cotaV(d, -CHAO, -topo, xc + 2.6 * f, `altura total ${metros(topo - CHAO)}`, { xRef: xc });
  // os níveis à esquerda
  const xn = hMin - 1.8 * f;
  marcaDeNivel(d, xn, 0, textoDoNivel(0), { nome: 'piso' });
  for (const pav of modelo.pavimentos.slice(1)) marcaDeNivel(d, xn, -pav.z0, textoDoNivel(pav.z0), { nome: `piso ${abreviarNome(pav.nome).toLowerCase()}` });
  marcaDeNivel(d, xn, -modelo.topoDasParedes, textoDoNivel(modelo.topoDasParedes), { nome: 'topo das paredes' });
  if (topo > modelo.topoDasParedes + 30) marcaDeNivel(d, xn, -topo, textoDoNivel(topo), { nome: modelo.telhado && modelo.telhado.forma === 'laje-plana' ? 'platibanda' : 'cumeeira' });
  const topoDaChamine = Math.max(0, ...acima.flatMap((fc) => fc.pontos.map((q) => q[2])));
  if (topoDaChamine > topo + 20) {
    // a marca ao lado da chaminé mais alta (à esquerda ela encostava na da cumeeira)
    const alta = acima.filter((fc) => fc.pontos.some((q) => q[2] >= topoDaChamine - 0.5));
    const hDaChamine = Math.max(...alta.flatMap((fc) => fc.pontos.map(([x, y]) => vista.h(x, y))));
    marcaDeNivel(d, hDaChamine + 1.8 * f, -topoDaChamine, textoDoNivel(Math.round(topoDaChamine)), { nome: 'chaminé', lado: 'direita' });
    d.notas.push('Chaminé: 60 cm acima do telhado em volta dela e pelo menos 30 cm acima da cumeeira, como no 3D.');
  }

  texto(d, Wv / 2, yChao + 5.2 * f, info.nome.toUpperCase(), { tam: f * 1.05, peso: 700 });
  d.notas.push('Medidas em metros; níveis a partir do piso pronto do térreo.');
  if (modelo.telhado && modelo.telhado.presumido) d.notas.push('Telhado: o que o app supôs (duas águas com telha cerâmica), como no 3D.');
  return d;
}
