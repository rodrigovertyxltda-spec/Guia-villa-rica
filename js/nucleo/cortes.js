// Cortes do estudo (parte 3 do 3D): AA (longitudinal, ao longo do lado maior) e BB (transversal).
//
// O plano do corte passa onde corta mais portas e janelas (e a escada, no sobrado), longe de parede no mesmo sentido.
// No desenho:
// - o que o plano corta, cheio (escuro): as paredes (com os vãos cortados), o piso, as lajes entre os pavimentos (com o
//   vão da escada), a laje de cima (quando a obra tem), o oitão e o telhado (as MESMAS faces do 3D, cortadas pelo
//   plano), as terças do galpão;
// - o que fica além do plano, em traço cinza: as paredes do fundo com as portas e janelas, o telhado e a estrutura
//   metálica que se veem;
// - a fundação como símbolo (o baldrame e as sapatas da estrutura sugerida, em tracejado, embaixo do chão);
// - o chão, os níveis (+0,00 do piso, os pisos dos pavimentos, o topo das paredes, a cumeeira), o pé-direito e o nome
//   dos cômodos cortados.
//
// Regra pura: monta as peças do desenho (centímetros; y para baixo: y = −z).

import { metros } from './planta.js';
import { abreviarNome } from './planta-svg.js';
import { alturaDoVao, tipoDaEsquadria } from './esquadrias.js';
import {
  CHAO, TEXTO_DO_ESTUDO, aberturasDaParede, area, cortePeloPlano, cotaV, estiloDaFace, facesNaVista, linha, marcaDeNivel,
  novoDesenho, pontosDoRetangulo, recortarPoligono, retangulo, texto, textoDoNivel, larguraDoTexto, caixaDoDesenho,
} from './desenhos-base.js';
import { desenharVao } from './fachadas.js';

/**
 * Como o corte é visto. eixo 'x': o plano x = valor, visto do lado de x maior (a frente fica à esquerda, como na
 * fachada lateral direita); eixo 'y': o plano y = valor, visto da frente (como a fachada da frente). Fica o que está
 * além do plano (a coordenada menor que o valor).
 */
export function vistaDoCorte(eixo, W, L) {
  return eixo === 'x'
    ? { eixo, d: [1, 0, 0], largura: L, h: (x, y) => L - y, ao: 'y', perp: 'x' }
    : { eixo: 'y', d: [0, 1, 0], largura: W, h: (x) => x, ao: 'x', perp: 'y' };
}

const faixa = (r, k) => (k === 'x' ? [r.x1, r.x2] : [r.y1, r.y2]);

/**
 * Onde passam os cortes AA (longitudinal) e BB (transversal).
 * @param {object} modelo modeloDoEstudo
 * @returns {Array<{id: 'AA'|'BB', nome: string, eixo: 'x'|'y', valor: number}>}
 */
export function escolherCortes(modelo) {
  const { W, L } = modelo;
  const longitudinal = L >= W ? 'x' : 'y';
  const transversal = longitudinal === 'x' ? 'y' : 'x';
  return [
    { id: 'AA', nome: 'Corte AA (longitudinal)', eixo: longitudinal, valor: melhorPlano(modelo, longitudinal) },
    { id: 'BB', nome: 'Corte BB (transversal)', eixo: transversal, valor: melhorPlano(modelo, transversal) },
  ];
}

/** O valor do plano eixo = c que corta mais vãos, longe de parede do mesmo sentido (inteiro, cm). */
export function melhorPlano(modelo, eixo) {
  const total = eixo === 'x' ? modelo.W : modelo.L;
  const E = 15;
  const candidatos = new Set([Math.round(total / 2)]);
  const vaos = [];
  const paralelas = [];
  const escadas = [];
  for (const pav of modelo.pavimentos) {
    (pav.paredes || []).forEach((p, idx) => {
      if (!p) return;
      const [a, b] = faixa(p, eixo);
      // a parede que corre no outro sentido (a que o plano atravessa) tem a faixa larga no eixo do plano
      if (b - a <= 40) paralelas.push([a, b]);
      for (const { item, qual } of aberturasDaParede(pav, idx)) {
        const [o1, o2] = faixa(item, eixo);
        if (o2 - o1 <= 40) continue;
        const peso = qual === 'janela' ? 2 : (tipoDaEsquadria(item, qual) ? 1.5 : 0.6);
        vaos.push({ a: o1, b: o2, peso });
        candidatos.add(Math.round((o1 + o2) / 2));
      }
    });
    if (pav.escada) {
      const r = { x1: pav.escada.x, x2: pav.escada.x + pav.escada.largura, y1: pav.escada.y, y2: pav.escada.y + pav.escada.comprimento };
      const [a, b] = faixa(r, eixo);
      escadas.push([a, b]);
      candidatos.add(Math.round(a + (b - a) * 0.3));
    }
    for (const c of pav.comodos || []) {
      const [a, b] = eixo === 'x' ? [c.x, c.x + c.largura] : [c.y, c.y + c.comprimento];
      candidatos.add(Math.round((a + b) / 2));
    }
  }
  let melhor = null;
  for (const c of [...candidatos].sort((p, q) => p - q)) {
    if (c < E + 30 || c > total - E - 30) continue;
    if (paralelas.some(([a, b]) => c > a - 12 && c < b + 12)) continue;
    let nota = 0;
    for (const v of vaos) if (c >= v.a + 12 && c <= v.b - 12) nota += v.peso;
    for (const [a, b] of escadas) if (c > a + 20 && c < b - 20) nota += 3;
    nota -= Math.abs(c - total / 2) / Math.max(1, total) * 0.8;
    if (!melhor || nota > melhor.nota + 1e-9) melhor = { c, nota };
  }
  if (melhor) return melhor.c;
  // sem lugar livre: o meio, empurrado para fora de qualquer parede
  let c = Math.round(total / 2);
  for (const [a, b] of paralelas) if (c > a - 12 && c < b + 12) c = Math.round(b + 30);
  return Math.min(total - E - 20, Math.max(E + 20, c));
}

/**
 * O desenho de um corte.
 * @param {object} modelo modeloDoEstudo
 * @param {{id: string, nome: string, eixo: 'x'|'y', valor: number}} def escolherCortes
 */
export function corte(modelo, def) {
  const d = novoDesenho({ id: `corte-${def.id.toLowerCase()}`, nome: def.nome, tipo: 'corte', f: modelo.f });
  const f = d.f;
  const c = def.valor;
  const vista = vistaDoCorte(def.eixo, modelo.W, modelo.L);
  const Wv = vista.largura;
  const { pe, laje, pavimentos } = modelo;
  const ultimo = pavimentos.length - 1;
  const perp = vista.perp;
  const H = (a, b) => [vista.h(...(perp === 'x' ? [0, a] : [a, 0])), vista.h(...(perp === 'x' ? [0, b] : [b, 0]))].sort((p, q) => p - q);
  const cruza = (r) => {
    const [a, b] = faixa(r, perp);
    return a < c - 0.5 && b > c + 0.5;
  };
  const alem = (r) => faixa(r, perp)[1] <= c + 0.5;

  // ── além do plano (cinza): paredes e vãos, da mais longe para a mais perto
  const fundo = [];
  for (const pav of pavimentos) {
    (pav.paredes || []).forEach((p, idx) => {
      if (!p || !alem(p)) return;
      const [h1, h2] = H(...faixa(p, vista.ao));
      const vaos = [];
      for (const { item, qual } of aberturasDaParede(pav, idx)) {
        const z = alturaDoVao(item, qual, pe);
        if (!z) continue;
        const [a, b] = H(...faixa(item, vista.ao));
        if (b - a < 2) continue;
        vaos.push({ h1: a, h2: b, z1: pav.z0 + z.z1, z2: pav.z0 + z.z2, tipo: tipoDaEsquadria(item, qual) });
      }
      fundo.push({ longe: c - faixa(p, perp)[1], h1, h2, z1: pav.z0, z2: pav.z0 + pe, vaos });
    });
  }
  fundo.sort((a, b) => b.longe - a.longe);
  for (const p of fundo) {
    retangulo(d, p.h1, -p.z1, p.h2, -p.z2, 'fundoParede', { buracos: p.vaos.map((v) => pontosDoRetangulo(v.h1, -v.z2, v.h2, -v.z1)) });
    for (const v of p.vaos) desenharVao(d, v, v.tipo, { fundo: true });
  }
  // o telhado e a estrutura metálica além do plano (recortados no plano)
  const recortadas = (faces) => faces.map((face) => ({ ...face, pontos: recortarPoligono(face.pontos, perp, c, 'menos') })).filter((face) => face.pontos.length >= 3);
  // a churrasqueira e o fogão a lenha além do plano (ou cortados por ele), quando nenhuma parede fica na frente
  const facesDosFogos = modelo.facesDosFogos || [];
  const paredesNaFrente = (r) => pavimentos[0] && (pavimentos[0].paredes || []).some((p) => {
    if (!p) return false;
    const [a, b] = faixa(p, perp);
    const [pa, pb] = faixa(p, vista.ao);
    const [ra, rb] = faixa(r, vista.ao);
    return a >= faixa(r, perp)[1] - 0.5 && b <= c + 0.5 && pb > ra + 1 && pa < rb - 1;
  });
  const fogosVistos = facesDosFogos.filter((fc) => fc.camada !== 'cobertura' && fc.caixa && (cruza(fc.caixa) || alem(fc.caixa)) && !paredesNaFrente(fc.caixa));
  for (const face of facesNaVista(recortadas(fogosVistos), vista)) area(d, face.pts, 'fundoParede');
  for (const face of facesNaVista(recortadas(modelo.metal), vista)) area(d, face.pts, 'fundoParede');
  for (const face of facesNaVista(recortadas([...modelo.facesDoTelhado, ...facesDosFogos.filter((fc) => fc.camada === 'cobertura')]), vista)) {
    const { estilo } = estiloDaFace(face);
    area(d, face.pts, estilo === 'telha' ? 'fundoTelha' : 'fundoParede');
  }

  // ── a fundação (símbolo, embaixo do chão): o baldrame cortado e as sapatas da estrutura sugerida
  const usadas = [];
  const fundacoes = (modelo.fundacao || [])
    .filter((p) => p.caixa && (cruza(p.caixa) || alem(p.caixa)))
    .map((p) => ({ p, longe: c - faixa(p.caixa, perp)[1] }))
    .sort((a, b) => a.longe - b.longe);
  for (const { p } of fundacoes) {
    const [h1, h2] = H(...faixa(p.caixa, vista.ao));
    const z1 = p.caixa.z1;
    const z2 = Math.min(p.caixa.z2, CHAO);
    if (z2 - z1 < 1 || h2 - h1 < 1) continue;
    if (p.tipo !== 'baldrame') {
      // uma sapata (e o arranque) por coluna: a mais perto do plano
      if (usadas.some(([a, b, t]) => t === p.tipo && h1 < b - 1 && a < h2 - 1)) continue;
      usadas.push([h1, h2, p.tipo]);
    } else if (!cruza(p.caixa)) continue;
    retangulo(d, h1, -z2, h2, -z1, 'fundacao');
  }

  // ── o que o plano corta (cheio)
  // piso do térreo (a base do 3D)
  retangulo(d, 0, 0, Wv, -CHAO, 'piso');
  for (const pav of pavimentos) {
    // laje do piso (pavimentos de cima), com o vão da escada de baixo quando o plano passa por ela
    if (pav.indice > 0) {
      const debaixo = pavimentos[pav.indice - 1].escada;
      let vazio = null;
      if (debaixo) {
        const r = { x1: debaixo.x, x2: debaixo.x + debaixo.largura, y1: debaixo.y, y2: debaixo.y + debaixo.comprimento };
        if (cruza(r)) vazio = H(...faixa(r, vista.ao));
      }
      const trechos = vazio ? [[0, vazio[0]], [vazio[1], Wv]] : [[0, Wv]];
      for (const [a, b] of trechos) retangulo(d, a, -(pav.z0 - laje), b, -pav.z0, 'corte');
    }
    // paredes cortadas (sem os vãos que o plano atravessa)
    (pav.paredes || []).forEach((p, idx) => {
      if (!p || !cruza(p)) return;
      const [h1, h2] = H(...faixa(p, vista.ao));
      const cheios = [[0, pe]];
      for (const { item, qual } of aberturasDaParede(pav, idx)) {
        if (!cruza(item)) continue;
        const z = alturaDoVao(item, qual, pe);
        if (!z) continue;
        for (let i = cheios.length - 1; i >= 0; i -= 1) {
          const [a, b] = cheios[i];
          if (z.z2 <= a || z.z1 >= b) continue;
          cheios.splice(i, 1, ...[[a, z.z1], [z.z2, b]].filter(([x, y]) => y - x > 0.5));
        }
        if (qual === 'janela') {
          // a janela cortada: o caixilho no meio da parede e o peitoril
          const m = (h1 + h2) / 2;
          linha(d, [[m - 2, -(pav.z0 + z.z1)], [m - 2, -(pav.z0 + z.z2)]], 'fina');
          linha(d, [[m + 2, -(pav.z0 + z.z1)], [m + 2, -(pav.z0 + z.z2)]], 'fina');
          linha(d, [[h1 - 3, -(pav.z0 + z.z1)], [h2 + 3, -(pav.z0 + z.z1)]], 'contorno');
        }
      }
      for (const [a, b] of cheios) retangulo(d, h1, -(pav.z0 + a), h2, -(pav.z0 + b), 'corte');
    });
  }
  // o forro (sem laje em cima): uma linha fina embaixo do telhado, entre as paredes de fora
  const topo = modelo.topoDasParedes;
  const comLaje = Boolean(modelo.telhado && (modelo.telhado.laje || modelo.telhado.forma === 'laje-plana'));
  if (!comLaje && !modelo.ehGalpao) linha(d, [[15, -topo], [Wv - 15, -topo]], 'contorno');

  // o telhado cortado: blocos (laje, platibanda, cumeeira) cheios; as águas em traço grosso; o oitão como parede
  for (const face of modelo.facesDoTelhado) {
    if (face.bloco) continue;
    const s = cortePeloPlano(face.pontos, perp, c);
    if (!s) continue;
    const [p1, p2] = s.map(([x, y, z]) => [vista.h(x, y), -z]);
    if (face.tipo === 'oitao') {
      // o oitão fica em cima da parede de fora: para dentro da casa, na espessura dela
      const n = face.normal;
      const passo = vista.ao === 'x' ? -n[0] : -n[1];
      const dentro = Math.sign(vista.ao === 'x' ? passo : -passo) * 15;
      const xs = [p1[0], p1[0] + dentro].sort((a, b) => a - b);
      retangulo(d, xs[0], Math.min(p1[1], p2[1]), xs[1], Math.max(p1[1], p2[1]), 'corte');
    } else {
      linha(d, [p1, p2], 'telhaCorte');
    }
  }
  const blocosCortados = new Set();
  for (const face of [...modelo.facesDoTelhado, ...modelo.metal]) {
    const k = face.caixa;
    if (!face.bloco || !k || blocosCortados.has(k) || !cruza(k)) continue;
    blocosCortados.add(k);
    const [h1, h2] = H(...faixa(k, vista.ao));
    retangulo(d, h1, -k.z1, h2, -k.z2, 'corte');
  }

  // ── o chão (com a terra dos lados)
  const xs = [0, Wv];
  for (const face of modelo.facesDoTelhado) for (const [x, y] of face.pontos) xs.push(vista.h(x, y));
  const hMin = Math.min(...xs) - 1.5 * f;
  const hMax = Math.max(...xs) + 1.5 * f;
  linha(d, [[hMin, -CHAO], [0, -CHAO]], 'terreno');
  linha(d, [[Wv, -CHAO], [hMax, -CHAO]], 'terreno');
  for (const [a, b] of [[hMin, 0], [Wv, hMax]]) {
    for (let x = a + 8; x < b - 4; x += 16) linha(d, [[x, -CHAO + 2], [x - 10, -CHAO + 12]], 'terra');
  }

  // ── os nomes dos cômodos cortados e o pé-direito
  for (const pav of pavimentos) {
    const cortados = (pav.comodos || []).filter((cm) => cruza({ x1: cm.x, x2: cm.x + cm.largura, y1: cm.y, y2: cm.y + cm.comprimento }));
    let maior = null;
    for (const cm of cortados) {
      const [h1, h2] = H(...(vista.ao === 'x' ? [cm.x, cm.x + cm.largura] : [cm.y, cm.y + cm.comprimento]));
      const larg = h2 - h1;
      let nome = String(cm.nome || '');
      let tam = f * 0.78;
      if (larguraDoTexto(nome, tam, 600) > larg * 0.9) nome = abreviarNome(nome);
      while (tam > f * 0.5 && larguraDoTexto(nome, tam, 600) > larg * 0.9) tam *= 0.9;
      if (larguraDoTexto(nome, tam, 600) <= larg * 0.95 && cm.tipo !== 'escada') texto(d, (h1 + h2) / 2, -(pav.z0 + Math.min(55, pe * 0.2)), nome, { tam, peso: 600 }); // embaixo: na meia altura batia nas janelas do fundo
      if (cm.tipo !== 'escada' && cm.tipo !== 'circulacao' && (!maior || larg > maior.larg)) maior = { h1, h2, larg };
    }
    // o pé-direito: a cota dentro do maior cômodo cortado
    if (maior && maior.larg > 3 * f) {
      const x = maior.h1 + Math.min(maior.larg * 0.25, 2.5 * f);
      cotaV(d, -pav.z0, -(pav.z0 + pe), x, `pé-direito ${metros(pe)}`, { tam: f * 0.68 });
    }
  }

  // ── níveis à esquerda e cotas de altura à direita
  const xn = hMin - 0.6 * f;
  for (const pav of pavimentos) marcaDeNivel(d, xn, -pav.z0, textoDoNivel(pav.z0), { nome: pav.indice === 0 ? 'piso' : `piso ${abreviarNome(pav.nome).toLowerCase()}` });
  marcaDeNivel(d, xn, -topo, textoDoNivel(topo), { nome: comLaje ? 'laje' : (modelo.ehGalpao ? 'topo das paredes' : 'forro') });
  if (modelo.cumeeira > topo + 30) marcaDeNivel(d, xn, -modelo.cumeeira, textoDoNivel(modelo.cumeeira), { nome: modelo.telhado && modelo.telhado.forma === 'laje-plana' ? 'platibanda' : 'cumeeira' });
  const xc = hMax + 0.8 * f;
  const niveis = [0];
  for (const pav of pavimentos) {
    niveis.push(pav.z0 + pe);
    if (pav.indice < ultimo) niveis.push(pav.z0 + pe + laje);
  }
  if (modelo.cumeeira > niveis[niveis.length - 1] + 1) niveis.push(modelo.cumeeira);
  for (let i = 0; i + 1 < niveis.length; i += 1) cotaV(d, -niveis[i], -niveis[i + 1], xc, metros(niveis[i + 1] - niveis[i]));
  // o nível do terreno fica do lado direito: à esquerda ele encostava no do piso (só 10 cm abaixo)
  marcaDeNivel(d, xc + 2.6 * f, -CHAO, textoDoNivel(CHAO), { nome: 'terreno', lado: 'direita' });

  // o título abaixo de tudo (a fundação desce além do chão)
  const embaixo = caixaDoDesenho(d).y2;
  texto(d, Wv / 2, Math.max(-CHAO + 4.6 * f, embaixo + 2.2 * f), `CORTE ${def.id}`, { tam: f * 1.05, peso: 700 });

  // notas: a fundação e a laje são números de estrutura (sugestão para estudo)
  const e = modelo.estrutura || {};
  const partes = [];
  if (e.baldrame && e.pilar) partes.push(`baldrame de ${e.pilar.b} × ${e.baldrame.altura} cm`);
  if (e.sapata) partes.push(`${modelo.ehGalpao ? 'blocos' : 'sapatas'} de ${e.sapata.lado} × ${e.sapata.lado} cm`);
  if (partes.length) d.notas.push(`Fundação em símbolo (tracejado): ${partes.join(' e ')}.`);
  if (comLaje && e.laje && e.laje.espessura) d.notas.push(`Laje de ${e.laje.espessura} cm (${e.laje.texto || 'treliçada'}).`);
  if (pavimentos.length > 1) d.notas.push(`Laje entre os pavimentos: ${laje} cm, a do 3D.`);
  if (!comLaje && !modelo.ehGalpao) d.notas.push('Forro embaixo do telhado: o material fica a definir.');
  d.notas.push('Medidas em metros; níveis a partir do piso pronto do térreo.');
  if (partes.length || comLaje) {
    d.estudo = true;
    d.notas.push(TEXTO_DO_ESTUDO);
  }
  d.plano = { eixo: def.eixo, valor: c };
  return d;
}
