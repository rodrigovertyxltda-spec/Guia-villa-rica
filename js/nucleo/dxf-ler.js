// Leitura de planta em DXF (levantamento pela planta): o arquivo que o arquiteto ou o engenheiro manda. Lê só o
// básico do DXF em texto (ASCII), sem desenhar nada:
// - unidade: $INSUNITS do cabeçalho (1 polegada, 2 pé, 4 mm, 5 cm, 6 m); sem ela, pelo tamanho do desenho (uma casa
//   tem de 5 a 60 m de lado: acima de 2.000 é milímetro, acima de 200 é centímetro, senão metro) e a tela avisa;
// - cômodos: quando há camada de ambiente (AMBIENTE, ROOM, AREA...) com polilinhas fechadas, são elas. Senão, o app
//   monta as áreas fechadas pelas linhas das paredes (camadas PAREDE, WALL, ALV...; sem camada de parede, todas as
//   linhas menos as de cota, hachura, móvel, moldura, carimbo, escada, bancada e esquadria): junta as linhas
//   repetidas ou sobrepostas, fecha as frestas de até 6 mm nas pontas, fecha os vãos de porta e janela (os dois
//   batentes da mesma largura, um de frente para o outro) e separa as faces. Face fina (faixa de parede) e face que
//   contém outras (o contorno da casa) não são cômodo; cômodo tem de 1 a 300 m²;
// - área construída: a área por fora das paredes (o contorno de cada bloco de paredes, somando os pavimentos);
// - nome do cômodo: o TEXT ou MTEXT dentro dele que não é número, área nem etiqueta de porta ou janela;
// - paredes: com o contorno achado, a metade da soma dos perímetros dos cômodos e do contorno (pelo eixo nas de fora,
//   entre as faces nas de dentro); sem contorno, a soma das linhas das paredes (as duas faces), e quem decide se a
//   parede foi desenhada com as duas faces ou com uma linha só é js/nucleo/levantamento.js (contasDoLevantamento);
// - portas e janelas: os blocos (INSERT) com nome de porta ou janela ("PORTA_80", "P-80x210", "JAN150X120"); sem
//   bloco, as etiquetas de texto ("P 80x210", "J 150x120"); sem etiqueta, os arcos na camada de porta. O tamanho
//   sai do nome (em cm; porta sem altura tem 2,10 m). Passagem sem porta ("V1 90x210") é contada à parte.
// Limites: até 5 MB de texto, 20.000 entidades, 5.000 vértices por polilinha, 6.000 trechos de parede e 80 cômodos.
// Puro e determinístico: o mesmo arquivo dá sempre a mesma leitura. Nada de rede, de DOM ou de relógio.

/** Tamanho máximo do arquivo DXF lido (bytes). */
export const LIMITE_DO_DXF = 5 * 1024 * 1024;
export const LIMITE_DE_ENTIDADES = 20000;
const LIMITE_DE_VERTICES = 5000;
const LIMITE_DE_TRECHOS = 6000;
export const LIMITE_DE_COMODOS = 80;
const AREA_MINIMA = 1;
const AREA_MAXIMA = 300;
/** Fresta que o app fecha nas pontas das linhas (m). */
const FRESTA = 0.006;
/** Face mais fina que isso (2 × área ÷ perímetro, em m) é faixa de parede, não cômodo. */
const ESPESSURA_MINIMA_DO_COMODO = 0.35;

/** Metros por unidade do $INSUNITS. */
const UNIDADES = Object.freeze({ 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 });
const NOMES_DAS_UNIDADES = Object.freeze({ 0.0254: 'polegadas', 0.3048: 'pés', 0.001: 'milímetros', 0.01: 'centímetros', 1: 'metros' });

const CAMADA_DE_PAREDE = /(PAREDE|WALL|ALV|MURO)/i;
const CAMADA_DE_AMBIENTE = /(AMBIENTE|ROOM|AREA|COMODO|CÔMODO|ESPACO|ESPAÇO)/i;
/** Camadas que nunca são parede (sem camada de parede, o app usa todas as outras). */
const CAMADA_QUE_NAO_E_PAREDE = /(COTA|DIM|HACH|HATCH|MOBIL|MOVE|MÓVE|FURN|MOLDURA|CARIMBO|SELO|BANCADA|ESCADA|STAIR|DEFPOINTS|TEXT|PROJE|EIXO|GRID|PORTA|JANELA|ESQUADR|DOOR|WINDOW|LOUÇ|LOUC|LAYOUT|VEGET|PAISAG|LOTE|TERRENO|SITUA|NORTE|PISO)/i;
const CAMADA_DE_PORTA = /(PORTA|DOOR|ESQUADR)/i;
const CAMADA_DE_MOVEL = /(MOBIL|MOVE|MÓVE|FURN|LOUÇ|LOUC)/i;
const BLOCO_DE_PORTA = /^(PORTA|DOOR|PT[-_ ]?\d|P[-_ ]?\d)/i;
const BLOCO_DE_JANELA = /^(JANELA|JAN|WINDOW|BASCULANTE|VITRO|MAXIM|J[-_ ]?\d)/i;
const ETIQUETA = /^\s*([PJV])(?:\d{1,2}\s+|\s*[-_]?\s*)(\d{2,3})\s*[xX×]\s*(\d{2,3})\s*$/;

/** Pares (código, valor) do DXF em texto. */
function pares(texto) {
  const linhas = String(texto).split(/\r?\n/);
  const saida = [];
  for (let i = 0; i + 1 < linhas.length; i += 2) {
    const codigo = Number.parseInt(linhas[i].trim(), 10);
    if (!Number.isFinite(codigo)) return null;
    saida.push([codigo, linhas[i + 1].replace(/\s+$/, '')]);
  }
  return saida;
}

function num(v) {
  const n = Number.parseFloat(String(v).trim());
  return Number.isFinite(n) ? n : 0;
}

/** Área (com sinal tirado) e perímetro de um polígono. */
export function areaEPerimetro(pontos, fechado = true) {
  let area = 0;
  let perimetro = 0;
  const n = pontos.length;
  for (let i = 0; i < n; i += 1) {
    const a = pontos[i];
    const b = pontos[(i + 1) % n];
    if (i + 1 < n || fechado) {
      area += a.x * b.y - b.x * a.y;
      perimetro += Math.hypot(b.x - a.x, b.y - a.y);
    }
  }
  return { area: Math.abs(area) / 2, perimetro };
}

function areaComSinal(pontos) {
  let area = 0;
  for (let i = 0; i < pontos.length; i += 1) {
    const a = pontos[i];
    const b = pontos[(i + 1) % pontos.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function dentro(p, poligono) {
  let sim = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i, i += 1) {
    const a = poligono[i];
    const b = poligono[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) sim = !sim;
  }
  return sim;
}

function caixa(pontos) {
  let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
  for (const p of pontos) {
    if (p.x < x1) x1 = p.x;
    if (p.y < y1) y1 = p.y;
    if (p.x > x2) x2 = p.x;
    if (p.y > y2) y2 = p.y;
  }
  return { x1, y1, x2, y2 };
}

/** Um ponto de dentro do polígono (o centro, ou o meio da faixa mais larga numa altura). */
function pontoDeDentro(pontos) {
  const cx = caixa(pontos);
  const centro = { x: (cx.x1 + cx.x2) / 2, y: (cx.y1 + cx.y2) / 2 };
  if (dentro(centro, pontos)) return centro;
  for (const f of [0.5, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9]) {
    const y = cx.y1 + (cx.y2 - cx.y1) * f;
    const xs = [];
    for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i, i += 1) {
      const a = pontos[i];
      const b = pontos[j];
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
    xs.sort((a, b) => a - b);
    let melhor = null;
    for (let k = 0; k + 1 < xs.length; k += 2) if (!melhor || xs[k + 1] - xs[k] > melhor[1] - melhor[0]) melhor = [xs[k], xs[k + 1]];
    if (melhor && melhor[1] - melhor[0] > 1e-6) return { x: (melhor[0] + melhor[1]) / 2, y };
  }
  return centro;
}

/** Texto do MTEXT sem os códigos de formato ("\P", "{\fArial;Sala}"). */
function textoLimpo(t, maximo = 60) {
  return String(t || '')
    .replace(/\\P/g, ' ')
    .replace(/\\[A-Za-z][^;\\{}]*;/g, '')
    .replace(/\\~/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/%%[cdpCDP]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximo);
}

/** O nome sem a área escrita junto ("SALA 16,91 m²", "SALA A=16,45m²"). */
function semArea(t) {
  return t.replace(/(?:\s+|^)(?:(?:A|AREA|ÁREA)\s*[=:]\s*)?\d{1,4}(?:[.,]\d{1,3})?\s*m(?:²|2)\s*$/i, '').trim();
}

/** O texto é nome de cômodo? (não é número, área, cota, nível nem etiqueta de porta ou janela) */
function pareceNome(t) {
  if (!t || t.length < 2) return false;
  if (!/[A-Za-zÀ-ÿ]{2,}/.test(t)) return false;
  if (/^(A|AREA|ÁREA)\s*[=:]/i.test(t)) return false;
  if (/^\s*[\d.,]+\s*(m2|m²|m|cm|mm)?\s*$/i.test(t)) return false;
  if (/^(N\.?\s*[+-]|NIVEL|NÍVEL|ESC(?:\s|\.|:|$)|ESCALA|COTA|PD\s*[=:])/i.test(t)) return false;
  if (ETIQUETA.test(t)) return false;
  return true;
}

/** As entidades do DXF que importam, da seção ENTITIES. */
function entidades(lista) {
  const saida = { linhas: [], polilinhas: [], textos: [], blocos: [], arcos: [], unidade: null, demais: false };
  let secao = '';
  let i = 0;
  let atual = null;
  let poli = null; // POLYLINE antiga: os VERTEX vêm depois
  let quantas = 0;
  const fechar = () => {
    if (!atual) return;
    if (atual.tipo === 'LINE') saida.linhas.push(atual);
    else if (atual.tipo === 'LWPOLYLINE') saida.polilinhas.push(atual);
    else if (atual.tipo === 'TEXT' || atual.tipo === 'MTEXT') {
      // TEXT alinhado (centro, direita...) tem o ponto certo no código 11.
      if (atual.tipo === 'TEXT' && atual.tem11) { atual.x = atual.x2; atual.y = atual.y2; }
      saida.textos.push(atual);
    } else if (atual.tipo === 'INSERT') saida.blocos.push(atual);
    else if (atual.tipo === 'ARC') saida.arcos.push(atual);
    atual = null;
  };
  for (; i < lista.length; i += 1) {
    const [codigo, valor] = lista[i];
    if (codigo === 0) {
      fechar();
      if (valor === 'SECTION') {
        const prox = lista[i + 1];
        secao = prox && prox[0] === 2 ? prox[1].trim() : '';
        i += 1;
        continue;
      }
      if (valor === 'ENDSEC') { secao = ''; continue; }
      if (secao !== 'ENTITIES') continue;
      quantas += 1;
      if (quantas > LIMITE_DE_ENTIDADES) { saida.demais = true; break; }
      if (valor === 'VERTEX' && poli) { atual = { tipo: 'VERTEX', x: 0, y: 0 }; continue; }
      if (valor === 'SEQEND') {
        if (poli) saida.polilinhas.push(poli);
        poli = null;
        continue;
      }
      if (poli && valor !== 'VERTEX') { saida.polilinhas.push(poli); poli = null; }
      if (valor === 'POLYLINE') { poli = { tipo: 'LWPOLYLINE', camada: '', pontos: [], fechada: false }; atual = { tipo: 'POLYLINE' }; continue; }
      if (['LINE', 'LWPOLYLINE', 'TEXT', 'MTEXT', 'INSERT', 'ARC'].includes(valor)) {
        atual = { tipo: valor, camada: '', pontos: [], fechada: false, x: 0, y: 0, x2: 0, y2: 0, tem11: false, texto: '', nome: '' };
      }
      continue;
    }
    if (secao === 'HEADER' && codigo === 9 && valor.trim() === '$INSUNITS') {
      const prox = lista[i + 1];
      if (prox && prox[0] === 70) saida.unidade = Number.parseInt(prox[1].trim(), 10);
      continue;
    }
    if (!atual) continue;
    if (atual.tipo === 'POLYLINE') {
      if (codigo === 8) poli.camada = valor.trim();
      if (codigo === 70) poli.fechada = (Number.parseInt(valor.trim(), 10) & 1) === 1;
      continue;
    }
    if (atual.tipo === 'VERTEX') {
      if (codigo === 10) atual.x = num(valor);
      if (codigo === 20) {
        atual.y = num(valor);
        if (poli.pontos.length < LIMITE_DE_VERTICES) poli.pontos.push({ x: atual.x, y: atual.y });
      }
      continue;
    }
    if (codigo === 8) atual.camada = valor.trim();
    else if (atual.tipo === 'LWPOLYLINE') {
      if (codigo === 70) atual.fechada = (Number.parseInt(valor.trim(), 10) & 1) === 1;
      else if (codigo === 10 && atual.pontos.length < LIMITE_DE_VERTICES) atual.pontos.push({ x: num(valor), y: 0 });
      else if (codigo === 20 && atual.pontos.length) atual.pontos[atual.pontos.length - 1].y = num(valor);
    } else if (codigo === 10) atual.x = num(valor);
    else if (codigo === 20) atual.y = num(valor);
    else if (codigo === 40) { if (atual.tipo === 'ARC') atual.raio = num(valor); else atual.altura = num(valor); }
    else if (codigo === 50 && atual.tipo === 'ARC') atual.angulo1 = num(valor);
    else if (codigo === 51 && atual.tipo === 'ARC') atual.angulo2 = num(valor);
    else if (codigo === 11) { atual.x2 = num(valor); atual.tem11 = true; }
    else if (codigo === 21) atual.y2 = num(valor);
    else if ((codigo === 1 || codigo === 3) && (atual.tipo === 'TEXT' || atual.tipo === 'MTEXT')) atual.texto += valor;
    else if (codigo === 2 && atual.tipo === 'INSERT') atual.nome = valor.trim();
  }
  fechar();
  if (poli) saida.polilinhas.push(poli);
  return saida;
}

/** Metros por unidade: a do cabeçalho ou, sem ela, pelo tamanho do desenho. */
function escolherUnidade(codigo, tamanho) {
  if (UNIDADES[codigo]) return { fator: UNIDADES[codigo], adivinhada: false };
  if (tamanho >= 2000) return { fator: 0.001, adivinhada: true };
  if (tamanho >= 200) return { fator: 0.01, adivinhada: true };
  return { fator: 1, adivinhada: true };
}

const r2 = (n) => Math.round(n * 100) / 100;

// ------------------------------------------------------------------ faces pelas linhas das paredes

/** Junta as linhas na mesma reta que se sobrepõem ou se tocam (linha repetida, linha partida em duas). */
function juntarColineares(trechos) {
  const grupos = [];
  for (const t of trechos) {
    let dx = t.b.x - t.a.x;
    let dy = t.b.y - t.a.y;
    const L = Math.hypot(dx, dy);
    dx /= L; dy /= L;
    if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
    const desvio = -dy * t.a.x + dx * t.a.y; // distância (com sinal) da reta à origem
    let g = grupos.find((o) => Math.abs(o.dx * dy - o.dy * dx) < 0.002 && Math.abs(o.desvio - desvio) < FRESTA / 2);
    if (!g) { g = { dx, dy, desvio, intervalos: [] }; grupos.push(g); }
    const s1 = g.dx * t.a.x + g.dy * t.a.y;
    const s2 = g.dx * t.b.x + g.dy * t.b.y;
    g.intervalos.push([Math.min(s1, s2), Math.max(s1, s2)]);
  }
  const saida = [];
  for (const g of grupos) {
    g.intervalos.sort((a, b) => a[0] - b[0]);
    let atual = null;
    const ponto = (s) => ({ x: g.dx * s - g.dy * g.desvio, y: g.dy * s + g.dx * g.desvio });
    for (const iv of g.intervalos) {
      if (atual && iv[0] <= atual[1] + FRESTA) atual[1] = Math.max(atual[1], iv[1]);
      else { if (atual) saida.push({ a: ponto(atual[0]), b: ponto(atual[1]) }); atual = [...iv]; }
    }
    if (atual) saida.push({ a: ponto(atual[0]), b: ponto(atual[1]) });
  }
  return saida;
}

/**
 * Fecha os vãos de porta e janela: dois batentes (trechos curtos, da espessura da parede) iguais, paralelos e um de
 * frente para o outro, de 30 cm a 4 m de distância, ganham as duas linhas das faces da parede entre eles.
 */
function fecharVaos(trechos) {
  const batentes = trechos
    .map((t) => ({ t, L: Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) }))
    .filter((b) => b.L >= 0.05 && b.L <= 0.35);
  const novos = [];
  const usados = new Set();
  for (let i = 0; i < batentes.length; i += 1) {
    if (usados.has(i)) continue;
    const J = batentes[i];
    const ux = (J.t.b.x - J.t.a.x) / J.L;
    const uy = (J.t.b.y - J.t.a.y) / J.L;
    let melhor = null;
    for (let k = 0; k < batentes.length; k += 1) {
      if (k === i || usados.has(k)) continue;
      const K = batentes[k];
      if (Math.abs(K.L - J.L) > 0.01) continue;
      // As pontas de K na mesma ordem das de J (ou trocadas), deslocadas só na perpendicular.
      for (const [p, q] of [[K.t.a, K.t.b], [K.t.b, K.t.a]]) {
        const vx = p.x - J.t.a.x;
        const vy = p.y - J.t.a.y;
        const wx = q.x - J.t.b.x;
        const wy = q.y - J.t.b.y;
        if (Math.hypot(vx - wx, vy - wy) > 0.01) continue;
        if (Math.abs(vx * ux + vy * uy) > 0.01) continue;
        const s = Math.hypot(vx, vy);
        if (s < 0.3 || s > 4) continue;
        if (!melhor || s < melhor.s) melhor = { k, s, p, q };
      }
    }
    if (melhor) {
      usados.add(i); usados.add(melhor.k);
      novos.push({ a: J.t.a, b: melhor.p }, { a: J.t.b, b: melhor.q });
    }
  }
  return trechos.concat(novos);
}

/** Parte os trechos onde se cruzam ou onde a ponta de um encosta (até a fresta) no outro. */
function partir(trechos) {
  const cortes = trechos.map((t) => [t.a, t.b]);
  for (let i = 0; i < trechos.length; i += 1) {
    const A = trechos[i];
    const ax = A.b.x - A.a.x;
    const ay = A.b.y - A.a.y;
    const LA = Math.hypot(ax, ay);
    for (let j = i + 1; j < trechos.length; j += 1) {
      const B = trechos[j];
      if (Math.max(B.a.x, B.b.x) < Math.min(A.a.x, A.b.x) - FRESTA || Math.min(B.a.x, B.b.x) > Math.max(A.a.x, A.b.x) + FRESTA) continue;
      if (Math.max(B.a.y, B.b.y) < Math.min(A.a.y, A.b.y) - FRESTA || Math.min(B.a.y, B.b.y) > Math.max(A.a.y, A.b.y) + FRESTA) continue;
      const bx = B.b.x - B.a.x;
      const by = B.b.y - B.a.y;
      const LB = Math.hypot(bx, by);
      const cruz = ax * by - ay * bx;
      if (Math.abs(cruz) < 1e-3 * LA * LB) continue; // paralelas: já juntadas
      const t = ((B.a.x - A.a.x) * by - (B.a.y - A.a.y) * bx) / cruz;
      const u = ((B.a.x - A.a.x) * ay - (B.a.y - A.a.y) * ax) / cruz;
      const fa = FRESTA / LA;
      const fb = FRESTA / LB;
      if (t < -fa || t > 1 + fa || u < -fb || u > 1 + fb) continue;
      const p = { x: A.a.x + ax * t, y: A.a.y + ay * t };
      cortes[i].push(p);
      cortes[j].push(p);
    }
  }
  const pedacos = [];
  trechos.forEach((t, i) => {
    const dx = t.b.x - t.a.x;
    const dy = t.b.y - t.a.y;
    const pts = cortes[i].map((p) => ({ p, s: (p.x - t.a.x) * dx + (p.y - t.a.y) * dy })).sort((a, b) => a.s - b.s);
    for (let k = 0; k + 1 < pts.length; k += 1) pedacos.push({ a: pts[k].p, b: pts[k + 1].p });
  });
  return pedacos;
}

/** As voltas fechadas do desenho (anti-horária: uma face por dentro; horária: contorno por fora ou buraco). */
function voltasDoDesenho(pedacos) {
  const vertices = [];
  const grade = new Map();
  const vertice = (p) => {
    const gx = Math.floor(p.x / FRESTA);
    const gy = Math.floor(p.y / FRESTA);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const v of grade.get(`${gx + dx}:${gy + dy}`) || []) {
          if (Math.hypot(vertices[v].x - p.x, vertices[v].y - p.y) <= FRESTA) return v;
        }
      }
    }
    vertices.push({ x: p.x, y: p.y });
    const k = `${gx}:${gy}`;
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push(vertices.length - 1);
    return vertices.length - 1;
  };
  const vizinhos = new Map();
  const ligar = (u, v) => {
    if (!vizinhos.has(u)) vizinhos.set(u, new Set());
    vizinhos.get(u).add(v);
  };
  for (const p of pedacos) {
    const u = vertice(p.a);
    const v = vertice(p.b);
    if (u === v) continue;
    ligar(u, v); ligar(v, u);
  }
  // Tira as pontas soltas (linha que não fecha nada).
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const [v, viz] of vizinhos) {
      if (viz.size <= 1) {
        for (const w of viz) vizinhos.get(w)?.delete(v);
        vizinhos.delete(v);
        mudou = true;
      }
    }
  }
  const ordem = new Map();
  for (const [v, viz] of vizinhos) {
    const angulo = (a) => Math.atan2(vertices[a].y - vertices[v].y, vertices[a].x - vertices[v].x);
    ordem.set(v, [...viz].sort((a, b) => angulo(a) - angulo(b)));
  }
  const visto = new Set();
  const voltas = [];
  for (const [u, lista] of ordem) {
    for (const v of lista) {
      if (visto.has(`${u}>${v}`)) continue;
      const pontos = [];
      let a = u;
      let b = v;
      for (let passo = 0; passo < 20000; passo += 1) {
        const k = `${a}>${b}`;
        if (visto.has(k)) break;
        visto.add(k);
        pontos.push(vertices[a]);
        const em = ordem.get(b);
        const i = em.indexOf(a);
        const c = em[(i - 1 + em.length) % em.length];
        a = b; b = c;
      }
      if (pontos.length >= 3) voltas.push({ pontos, area: areaComSinal(pontos) });
    }
  }
  return voltas;
}

/** Cômodos e contorno pelas linhas: { comodos: [{pontos, area, perimetro, caixa, meio}], construida, contorno }. */
function comodosPelasLinhas(trechos) {
  const juntos = juntarColineares(trechos);
  const voltas = voltasDoDesenho(partir(fecharVaos(juntos)));
  const faces = voltas.filter((v) => v.area > 0);
  const candidatos = faces
    .map((v) => {
      const { perimetro } = areaEPerimetro(v.pontos);
      return { pontos: v.pontos, area: v.area, perimetro, caixa: caixa(v.pontos), meio: pontoDeDentro(v.pontos) };
    })
    .filter((c) => c.area >= AREA_MINIMA && (2 * c.area) / c.perimetro >= ESPESSURA_MINIMA_DO_COMODO);
  // A face que contém outra é o contorno (desenho em polilinhas: o contorno da casa e os cômodos dentro).
  const comodos = candidatos.filter((c) => c.area <= AREA_MAXIMA
    && !candidatos.some((o) => o !== c && o.area < c.area && dentro(o.meio, c.pontos)));
  // O contorno por fora: as voltas horárias que não são buraco de uma face e têm cômodo dentro.
  let construida = 0;
  let contorno = 0;
  for (const v of voltas) {
    if (v.area >= 0) continue;
    const esquerda = v.pontos.reduce((mais, p) => (p.x < mais.x ? p : mais), v.pontos[0]);
    const fora = { x: esquerda.x - FRESTA / 2, y: esquerda.y };
    if (faces.some((f) => f.area > -v.area && dentro(fora, f.pontos))) continue;
    if (!comodos.some((c) => dentro(c.meio, v.pontos))) continue;
    construida += -v.area;
    contorno += areaEPerimetro(v.pontos).perimetro;
  }
  return { comodos, construida, contorno };
}

// ------------------------------------------------------------------ portas e janelas

/** Largura e altura (m) pelo nome do bloco ou pela etiqueta, em cm ("80x210", "PORTA_80", "JAN150X120"). */
function tamanhoPeloNome(nome, ehPorta) {
  const duplo = /(\d{2,3})\s*[xX×]\s*(\d{2,3})/.exec(nome);
  if (duplo) return { largura: Number(duplo[1]) / 100, altura: Number(duplo[2]) / 100 };
  const um = /(\d{2,3})/.exec(nome);
  if (um) return { largura: Number(um[1]) / 100, altura: ehPorta ? 2.1 : null };
  return { largura: null, altura: ehPorta ? 2.1 : null };
}

/** Agrupa por tamanho, do mais comum para o menos. */
function porTamanho(lista) {
  const mapa = new Map();
  for (const t of lista) {
    const k = `${t.largura}|${t.altura}`;
    if (!mapa.has(k)) mapa.set(k, { largura: t.largura, altura: t.altura, quantidade: 0 });
    mapa.get(k).quantidade += 1;
  }
  return [...mapa.values()].sort((a, b) => b.quantidade - a.quantidade || (b.largura || 0) - (a.largura || 0));
}

function esquadrias(e) {
  const blocos = e.blocos.filter((b) => !CAMADA_DE_MOVEL.test(b.camada));
  const portasEmBloco = blocos.filter((b) => BLOCO_DE_PORTA.test(b.nome)).map((b) => tamanhoPeloNome(b.nome, true));
  const janelasEmBloco = blocos.filter((b) => !BLOCO_DE_PORTA.test(b.nome) && BLOCO_DE_JANELA.test(b.nome)).map((b) => tamanhoPeloNome(b.nome, false));
  const etiquetas = { P: [], J: [], V: [] };
  for (const t of e.textos.slice(0, 4000)) {
    const m = ETIQUETA.exec(textoLimpo(t.texto));
    if (m) etiquetas[m[1].toUpperCase()].push({ largura: Number(m[2]) / 100, altura: Number(m[3]) / 100 });
  }
  let portas = portasEmBloco.length ? portasEmBloco : etiquetas.P;
  if (!portas.length) portas = e.arcos.filter((a) => CAMADA_DE_PORTA.test(a.camada)).map(() => ({ largura: null, altura: 2.1 }));
  const janelas = janelasEmBloco.length ? janelasEmBloco : etiquetas.J;
  return { portas: porTamanho(portas.slice(0, 200)), janelas: porTamanho(janelas.slice(0, 200)), vaos: etiquetas.V.length };
}

const soma = (lista) => lista.reduce((s, x) => s + x.quantidade, 0);

/**
 * Lê a planta em DXF.
 * @param {string} texto o conteúdo do arquivo
 * @returns {{ok: false, texto: string} | {ok: true, unidade: string, unidadeAdivinhada: boolean,
 *   comodos: Array<{nome: string, largura: number, comprimento: number, area: number, perimetro: number}>,
 *   areaConstruida: number|null, paredesMetros: number|null, paredesLinhasMetros: number|null, contornoMetros: number|null,
 *   portas: number, janelas: number, vaos: number,
 *   portasPorTamanho: Array<{largura: number|null, altura: number|null, quantidade: number}>,
 *   janelasPorTamanho: Array<{largura: number|null, altura: number|null, quantidade: number}>, avisos: string[]}}
 */
export function lerDxf(texto) {
  if (typeof texto !== 'string' || !texto.trim()) return { ok: false, texto: 'O arquivo está vazio.' };
  if (texto.length > LIMITE_DO_DXF) return { ok: false, texto: 'O DXF passa de 5 MB. Mande só a planta baixa, sem as outras folhas.' };
  if (/^AutoCAD Binary DXF/.test(texto)) return { ok: false, texto: 'Este DXF é binário. Salve de novo como DXF em texto (ASCII).' };
  const lista = pares(texto);
  if (!lista || !lista.some(([c, v]) => c === 0 && v === 'SECTION')) return { ok: false, texto: 'Não deu para ler este DXF. Salve de novo como DXF em texto (ASCII).' };
  const e = entidades(lista);
  const avisos = [];
  if (e.demais) avisos.push(`O desenho tem mais de ${LIMITE_DE_ENTIDADES.toLocaleString('pt-BR')} peças: o app leu só as primeiras.`);

  // O tamanho do desenho, para adivinhar a unidade (e o canto, para tirar coordenada grande como a de UTM).
  const todos = [];
  for (const l of e.linhas) todos.push({ x: l.x, y: l.y }, { x: l.x2, y: l.y2 });
  for (const p of e.polilinhas) for (const q of p.pontos) todos.push(q);
  const cx = todos.length ? caixa(todos) : { x1: 0, y1: 0, x2: 0, y2: 0 };
  const { fator, adivinhada } = escolherUnidade(e.unidade, Math.max(cx.x2 - cx.x1, cx.y2 - cx.y1));
  if (adivinhada) avisos.push(`O arquivo não diz a unidade. O app leu como ${NOMES_DAS_UNIDADES[fator]}: confira as medidas.`);
  const m = (p) => ({ x: (p.x - cx.x1) * fator, y: (p.y - cx.y1) * fator });

  // Linhas das paredes: as das camadas de parede; sem camada de parede, as que não são cota, móvel, moldura etc.
  const temParede = e.linhas.some((l) => CAMADA_DE_PAREDE.test(l.camada)) || e.polilinhas.some((p) => CAMADA_DE_PAREDE.test(p.camada));
  const daParede = (camada) => (temParede ? CAMADA_DE_PAREDE.test(camada) : !CAMADA_QUE_NAO_E_PAREDE.test(camada) && !CAMADA_DE_AMBIENTE.test(camada));
  let trechos = [];
  for (const l of e.linhas) if (daParede(l.camada)) trechos.push({ a: m({ x: l.x, y: l.y }), b: m({ x: l.x2, y: l.y2 }) });
  for (const p of e.polilinhas) {
    if (!daParede(p.camada)) continue;
    const pts = p.pontos.map(m);
    for (let i = 0; i + 1 < pts.length; i += 1) trechos.push({ a: pts[i], b: pts[i + 1] });
    if (p.fechada && pts.length > 2) trechos.push({ a: pts[pts.length - 1], b: pts[0] });
  }
  trechos = trechos.filter((t) => Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) > 0.001);
  if (trechos.length > LIMITE_DE_TRECHOS) {
    avisos.push('O desenho tem linhas demais: o app leu só uma parte das paredes.');
    trechos = trechos.slice(0, LIMITE_DE_TRECHOS);
  }

  // Cômodos: as polilinhas fechadas da camada de ambiente, se houver; senão, as faces pelas linhas.
  const fechadas = e.polilinhas.filter((p) => p.pontos.length >= 3 && (p.fechada || (Math.hypot(p.pontos[0].x - p.pontos[p.pontos.length - 1].x, p.pontos[0].y - p.pontos[p.pontos.length - 1].y) < 1e-9)));
  const deAmbiente = fechadas.filter((p) => CAMADA_DE_AMBIENTE.test(p.camada) && !CAMADA_DE_PAREDE.test(p.camada));
  let candidatos;
  let construida = 0;
  let contorno = 0;
  if (deAmbiente.length) {
    candidatos = deAmbiente.map((p) => {
      const pontos = p.pontos.map(m);
      const { area, perimetro } = areaEPerimetro(pontos);
      return { pontos, area, perimetro, caixa: caixa(pontos) };
    }).filter((c) => c.area >= AREA_MINIMA && c.area <= AREA_MAXIMA * 4);
    // O contorno da casa: a que contém duas ou mais das outras.
    for (const c of [...candidatos].sort((a, b) => b.area - a.area)) {
      const contidas = candidatos.filter((o) => o !== c && o.area < c.area && dentro(pontoDeDentro(o.pontos), c.pontos)).length;
      if (contidas >= 2) {
        candidatos = candidatos.filter((o) => o !== c);
        construida = c.area;
        contorno = c.perimetro;
        break;
      }
    }
    candidatos = candidatos.filter((c) => c.area <= AREA_MAXIMA);
  } else {
    const pelasLinhas = trechos.length ? comodosPelasLinhas(trechos) : { comodos: [], construida: 0, contorno: 0 };
    candidatos = pelasLinhas.comodos;
    construida = pelasLinhas.construida;
    contorno = pelasLinhas.contorno;
  }
  // Duas polilinhas iguais (desenhadas duas vezes) contam uma vez.
  const vistas = new Set();
  candidatos = candidatos.filter((c) => {
    const chave = `${Math.round(c.caixa.x1 * 100)}:${Math.round(c.caixa.y1 * 100)}:${Math.round(c.caixa.x2 * 100)}:${Math.round(c.caixa.y2 * 100)}:${Math.round(c.area * 100)}`;
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
  // Ordem estável: de cima para baixo, da esquerda para a direita.
  candidatos.sort((a, b) => b.caixa.y2 - a.caixa.y2 || a.caixa.x1 - b.caixa.x1 || b.area - a.area);
  if (candidatos.length > LIMITE_DE_COMODOS) {
    avisos.push(`O desenho tem mais de ${LIMITE_DE_COMODOS} áreas fechadas: o app ficou com as ${LIMITE_DE_COMODOS} primeiras.`);
    candidatos = candidatos.slice(0, LIMITE_DE_COMODOS);
  }
  const textos = e.textos.slice(0, 4000)
    .map((t) => ({ ...m(t), texto: semArea(textoLimpo(t.texto)) }))
    .filter((t) => pareceNome(t.texto));
  const comodos = candidatos.map((c, i) => {
    const meio = c.meio || pontoDeDentro(c.pontos);
    const nome = textos.filter((t) => dentro(t, c.pontos))
      .sort((a, b) => Math.hypot(a.x - meio.x, a.y - meio.y) - Math.hypot(b.x - meio.x, b.y - meio.y))[0];
    const largura = c.caixa.x2 - c.caixa.x1;
    const alto = c.caixa.y2 - c.caixa.y1;
    // Cômodo que não é retângulo: a largura da caixa e o comprimento que dá a mesma área.
    const [l, comp] = largura <= alto ? [largura, alto] : [alto, largura];
    const comprimento = l > 0 ? c.area / l : comp;
    return { nome: nome ? nome.texto : `Cômodo ${i + 1}`, largura: r2(l), comprimento: r2(comprimento), area: r2(c.area), perimetro: r2(c.perimetro) };
  });

  // Paredes: a soma das linhas das camadas de parede (sem as repetidas).
  let paredes = null;
  if (temParede) {
    paredes = r2(juntarColineares(trechos).reduce((s, t) => s + Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), 0));
  } else {
    avisos.push('O arquivo não tem camada de parede: o app usou as linhas que não são cota, móvel nem moldura.');
  }

  const esq = esquadrias(e);
  if (esq.vaos) avisos.push(`${esq.vaos === 1 ? 'Uma passagem sem porta' : `${esq.vaos} passagens sem porta`} no desenho: não ${esq.vaos === 1 ? 'entra' : 'entram'} como porta.`);

  if (!comodos.length) {
    return { ok: false, texto: 'O app não achou cômodos fechados neste DXF. Escreva as medidas à mão, ou peça o DXF com as paredes ou os cômodos desenhados em linhas fechadas.', avisos };
  }
  return {
    ok: true,
    unidade: NOMES_DAS_UNIDADES[fator],
    unidadeAdivinhada: adivinhada,
    comodos,
    areaConstruida: construida > 0 ? r2(construida) : null,
    // Cada parede de dentro aparece no perímetro dos dois cômodos; a de fora, no cômodo e no contorno: a metade da
    // soma é o comprimento das paredes (pelo eixo nas de fora, entre as faces nas de dentro).
    paredesMetros: contorno > 0 ? r2((candidatos.reduce((s, c) => s + c.perimetro, 0) + contorno) / 2) : null,
    paredesLinhasMetros: paredes,
    contornoMetros: contorno > 0 ? r2(contorno) : null,
    portas: Math.min(soma(esq.portas), 200),
    janelas: Math.min(soma(esq.janelas), 200),
    vaos: esq.vaos,
    portasPorTamanho: esq.portas.slice(0, 12),
    janelasPorTamanho: esq.janelas.slice(0, 12),
    avisos,
  };
}

/**
 * As peças do DXF já separadas, para os leitores dos projetos de engenharia (js/nucleo/projeto-*.js): linhas,
 * polilinhas, arcos (com raio e ângulos), textos (com a altura, quando o arquivo diz) e blocos (INSERT: nome, camada,
 * posição), mais os metros por unidade do desenho ($INSUNITS ou, sem ele, pelo tamanho do desenho).
 * @param {string} texto o conteúdo do arquivo
 * @returns {{ok: false, texto: string} | {ok: true, fator: number, unidade: string, unidadeAdivinhada: boolean,
 *   demais: boolean, linhas: object[], polilinhas: object[], arcos: object[], textos: object[], blocos: object[]}}
 */
export function entidadesDoDxf(texto) {
  if (typeof texto !== 'string' || !texto.trim()) return { ok: false, texto: 'O arquivo está vazio.' };
  if (texto.length > LIMITE_DO_DXF) return { ok: false, texto: 'O DXF passa de 5 MB. Mande só a folha do projeto.' };
  if (/^AutoCAD Binary DXF/.test(texto)) return { ok: false, texto: 'Este DXF é binário. Salve de novo como DXF em texto (ASCII).' };
  const lista = pares(texto);
  if (!lista || !lista.some(([c, v]) => c === 0 && v === 'SECTION')) return { ok: false, texto: 'Não deu para ler este DXF. Salve de novo como DXF em texto (ASCII).' };
  const e = entidades(lista);
  const todos = [];
  for (const l of e.linhas) todos.push({ x: l.x, y: l.y }, { x: l.x2, y: l.y2 });
  for (const p of e.polilinhas) for (const q of p.pontos) todos.push(q);
  for (const b of e.blocos) todos.push({ x: b.x, y: b.y });
  const cx = todos.length ? caixa(todos) : { x1: 0, y1: 0, x2: 0, y2: 0 };
  const { fator, adivinhada } = escolherUnidade(e.unidade, Math.max(cx.x2 - cx.x1, cx.y2 - cx.y1));
  return {
    ok: true,
    fator,
    unidade: NOMES_DAS_UNIDADES[fator],
    unidadeAdivinhada: adivinhada,
    demais: e.demais,
    linhas: e.linhas,
    polilinhas: e.polilinhas,
    arcos: e.arcos,
    textos: e.textos.map((t) => ({ ...t, partes: String(t.texto).split(/\\P/).map((p) => textoLimpo(p, 300)).filter(Boolean), texto: textoLimpo(t.texto, 2000) })),
    blocos: e.blocos,
  };
}
