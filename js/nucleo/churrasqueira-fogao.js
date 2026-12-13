// Churrasqueira e fogão a lenha na planta, no 3D e nos desenhos (pedido do dono, 13/12/2026: "Adiciona fogão de lenha
// e churrasqueira").
//
// Regra pura: sem tela, sem banco, sem relógio, sem sorteio. A mesma obra e a mesma opção de planta dão sempre o mesmo
// lugar. A posição NÃO fica guardada na opção (a planta escolhida de antes continua valendo): sai da opção e dos
// parâmetros da obra toda vez, aqui.
//
// Onde vão (um padrão de bom senso, a conferir com quem projeta): na área gourmet; sem ela, na varanda; sem varanda, na
// cozinha (no retângulo sem planta, no cômodo único). Encostados numa parede de FORA, longe de porta e de janela, de
// preferência no fundo e perto de um canto. A churrasqueira tem coifa e chaminé de tijolo; o fogão a lenha, chapa de
// ferro e um tubo de chaminé. Na casa térrea a chaminé sobe pelo telhado; no sobrado (o andar de cima por cima), ela
// sai pela parede e sobe por fora.
//
// Unidades e eixos: os da planta (centímetros; x da esquerda para a direita; y do fundo, 0, para a frente, a rua).

/** As medidas de referência de cada peça (cm). Referência comum de obra, não regra. */
export const FOGOS = Object.freeze({
  churrasqueira: Object.freeze({
    id: 'churrasqueira', nome: 'Churrasqueira', sigla: 'CH', descricao: 'Churrasqueira de alvenaria com coifa e chaminé',
    largura: 110, fundo: 65, base: 90, boca: 165, coifa: 225, chamine: Object.freeze({ forma: 'quadrada', lado: 40 }),
  }),
  'fogao-lenha': Object.freeze({
    id: 'fogao-lenha', nome: 'Fogão a lenha', sigla: 'FL', descricao: 'Fogão a lenha de alvenaria com chapa de ferro e chaminé',
    largura: 110, fundo: 70, altura: 80, chamine: Object.freeze({ forma: 'redonda', diametro: 15 }),
  }),
});

/** A ordem em que entram (a churrasqueira primeiro: é a maior). */
export const ORDEM_DOS_FOGOS = Object.freeze(['churrasqueira', 'fogao-lenha']);

/** Quanto a chaminé passa do telhado (cm): do ponto mais alto do telhado num raio de 3 m. Referência de estudo. */
export const CHAMINE_ACIMA_DO_TELHADO = 60;
/** E o topo passa da cumeeira por pelo menos isto (cm). */
export const ACIMA_DA_CUMEEIRA = 30;

const CANDIDATOS = Object.freeze(['gourmet', 'varanda', 'cozinha']);
const MOLHADOS_E_PEQUENOS = new Set(['banheiro', 'banheiro-suite', 'lavabo', 'closet', 'despensa', 'circulacao', 'escada', 'vao', 'garagem', 'quarto', 'suite']);
const PREFERENCIA_DO_LADO = Object.freeze({ fundo: 0, esquerda: 1, direita: 1, frente: 3 });
const FOLGA = 10; // do canto e entre duas peças
const DA_PORTA = 15; // longe do batente

const num = (v, padrao = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : padrao;
};

function simOuNao(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  const t = String(v ?? '').trim().toLowerCase();
  if (['sim', 'true', 's'].includes(t)) return true;
  if (['nao', 'não', 'false', 'n'].includes(t)) return false;
  return null;
}

/**
 * Quais peças a obra tem, pelos parâmetros (os mesmos do orçamento) e pelas respostas do "Detalhar a obra".
 * - casa térrea e sobrado: "churrasqueira" (sem resposta, segue a área gourmet: a obra de antes do campo continua com
 *   a churrasqueira que tinha) e "fogaoLenha";
 * - área gourmet: a churrasqueira vem com ela (o modelo); o fogão a lenha só quando pedido.
 * @param {string} tipo
 * @param {Record<string, unknown>} [parametros]
 * @returns {string[]} ids de FOGOS, na ordem de ORDEM_DOS_FOGOS
 */
export function fogosDaObra(tipo, parametros = {}) {
  const p = parametros && typeof parametros === 'object' ? parametros : {};
  const respostas = p.detalhes && typeof p.detalhes === 'object' && p.detalhes.respostas && typeof p.detalhes.respostas === 'object'
    ? p.detalhes.respostas : {};
  let churrasqueira = false;
  let fogao = simOuNao(p.fogaoLenha) === true;
  if (tipo === 'casa-terrea' || tipo === 'sobrado') {
    const dita = simOuNao(p.churrasqueira);
    churrasqueira = dita === null ? simOuNao(p.gourmet) === true : dita;
  } else if (tipo === 'area-gourmet') {
    churrasqueira = simOuNao(p.churrasqueira) !== false;
    const r = respostas['gourmet-churrasqueira'];
    if (r === 'sem') churrasqueira = false;
    else if (['alvenaria', 'pre-moldada', 'com-forno'].includes(r)) churrasqueira = true;
    const rf = respostas['gourmet-fogao-lenha'];
    if (rf === 'sim') fogao = true;
    else if (rf === 'nao') fogao = false;
  } else return [];
  return ORDEM_DOS_FOGOS.filter((id) => (id === 'churrasqueira' ? churrasqueira : fogao));
}

// ───────────────────────── geometria do lugar ─────────────────────────

function retDoComodo(c) {
  return { x1: num(c.x), y1: num(c.y), x2: num(c.x) + num(c.largura), y2: num(c.y) + num(c.comprimento) };
}

const cruza = (a, b, folga = 0) => a.x1 < b.x2 + folga && a.x2 > b.x1 - folga && a.y1 < b.y2 + folga && a.y2 > b.y1 - folga;

/**
 * O lado do cômodo encostado numa parede de fora: a parede (de `pav.paredes`, externa e do mesmo lado) que cobre a
 * borda do cômodo. null quando a borda é parede de dentro.
 */
function paredeDeFora(pav, r, lado) {
  for (const p of pav.paredes || []) {
    if (!p || !p.externa || p.lado !== lado) continue;
    if (lado === 'fundo' && Math.abs(num(p.y2) - r.y1) <= 16 && num(p.x1) < r.x2 && num(p.x2) > r.x1) return p;
    if (lado === 'frente' && Math.abs(num(p.y1) - r.y2) <= 16 && num(p.x1) < r.x2 && num(p.x2) > r.x1) return p;
    if (lado === 'esquerda' && Math.abs(num(p.x2) - r.x1) <= 16 && num(p.y1) < r.y2 && num(p.y2) > r.y1) return p;
    if (lado === 'direita' && Math.abs(num(p.x1) - r.x2) <= 16 && num(p.y1) < r.y2 && num(p.y2) > r.y1) return p;
  }
  return null;
}

/** O eixo da parede do lado e o sentido de quem olha para dentro do cômodo. */
function eixoDoLado(lado, r) {
  switch (lado) {
    case 'frente': return { eixo: 'x', a1: r.x1, a2: r.x2, face: r.y2, sentido: -1 };
    case 'esquerda': return { eixo: 'y', a1: r.y1, a2: r.y2, face: r.x1, sentido: 1 };
    case 'direita': return { eixo: 'y', a1: r.y1, a2: r.y2, face: r.x2, sentido: -1 };
    default: return { eixo: 'x', a1: r.x1, a2: r.x2, face: r.y1, sentido: 1 };
  }
}

/**
 * Caixa (x1..y2) de um pedaço da peça em coordenadas da peça: u ao longo da parede (0 no começo da peça), v a
 * distância da face de dentro da parede (positivo para dentro do cômodo; negativo, para fora).
 * @param {{eixo: 'x'|'y', inicio: number, face: number, sentido: number}} f
 */
export function caixaNoFogo(f, u1, u2, v1, v2) {
  const a = [f.inicio + u1, f.inicio + u2];
  const b = [f.face + f.sentido * v1, f.face + f.sentido * v2];
  const [p1, p2] = [Math.min(...a), Math.max(...a)];
  const [q1, q2] = [Math.min(...b), Math.max(...b)];
  return f.eixo === 'x' ? { x1: p1, x2: p2, y1: q1, y2: q2 } : { x1: q1, x2: q2, y1: p1, y2: p2 };
}

/** Um ponto [x, y] em coordenadas da peça (u ao longo da parede, v para dentro). */
export function pontoNoFogo(f, u, v) {
  const a = f.inicio + u;
  const b = f.face + f.sentido * v;
  return f.eixo === 'x' ? [a, b] : [b, a];
}

/** A zona em que a porta gira ou passa (a folha, dos dois lados do vão), para nada ficar na frente dela. */
function zonaDaPorta(d) {
  const w = Math.max(60, num(d.largura, 80));
  const h = d.orientacao === 'h';
  return h
    ? { x1: num(d.x1) - DA_PORTA, x2: num(d.x2) + DA_PORTA, y1: num(d.y1) - w, y2: num(d.y2) + w }
    : { x1: num(d.x1) - w, x2: num(d.x2) + w, y1: num(d.y1) - DA_PORTA, y2: num(d.y2) + DA_PORTA };
}

/**
 * As janelas e portas da mesma parede de fora: as do térreo (a peça e a coifa tapariam) e, com a chaminé por fora,
 * as dos andares de cima (a chaminé passa na frente delas). `deCima`: só a faixa da chaminé conta.
 */
function janelasDoLado(opcao, lado, todos) {
  const lista = [];
  (opcao.pavimentos || []).forEach((pav, k) => {
    if (!todos && k > 0) return;
    for (const item of [...(pav.janelas || []), ...(pav.portas || [])]) {
      const p = (pav.paredes || [])[item.parede];
      if (p && p.externa && p.lado === lado) lista.push({ item, deCima: k > 0 });
    }
  });
  return lista;
}

function candidatosDeComodo(pav) {
  const comodos = (pav.comodos || []).filter((c) => c && num(c.largura) > 0 && num(c.comprimento) > 0);
  const lista = [];
  for (const tipo of CANDIDATOS) {
    for (const c of comodos.filter((x) => x.tipo === tipo).sort((a, b) => num(b.area) - num(a.area))) lista.push(c);
    // sala e cozinha num espaço só (opção C): a cozinha mora dentro dele
    if (tipo === 'cozinha') for (const c of comodos.filter((x) => x.integra && !lista.includes(x))) lista.push(c);
  }
  // sem nenhum (o retângulo sem planta, a área gourmet de cômodo único): o maior cômodo que não é molhado
  if (!lista.length) {
    for (const c of comodos.filter((x) => !MOLHADOS_E_PEQUENOS.has(x.tipo)).sort((a, b) => num(b.area) - num(a.area))) lista.push(c);
  }
  return lista;
}

/**
 * Tenta pôr uma peça num cômodo. Devolve a peça posta ou null.
 * @param {object} def FOGOS[id]
 */
function porNoComodo(def, c, pav, opcao, ocupados, { soDeFora, porParede, perto = null }) {
  const r = retDoComodo(c);
  const portas = (pav.portas || []).map(zonaDaPorta);
  const escada = pav.escada ? [{ x1: num(pav.escada.x), y1: num(pav.escada.y), x2: num(pav.escada.x) + num(pav.escada.largura), y2: num(pav.escada.y) + num(pav.escada.comprimento) }] : [];
  const lados = ['fundo', 'esquerda', 'direita', 'frente'].map((lado) => ({ lado, parede: paredeDeFora(pav, r, lado) }))
    .filter((x) => x.parede || !soDeFora)
    .sort((a, b) => (a.parede ? 0 : 10) + PREFERENCIA_DO_LADO[a.lado] - ((b.parede ? 0 : 10) + PREFERENCIA_DO_LADO[b.lado]));
  for (const { lado, parede } of lados) {
    const e = eixoDoLado(lado, r);
    const comprimento = e.a2 - e.a1;
    if (comprimento < def.largura + 2 * FOLGA) continue;
    const fundoDoComodo = e.eixo === 'x' ? r.y2 - r.y1 : r.x2 - r.x1;
    if (fundoDoComodo < def.fundo + 60) continue; // sobra lugar para quem usa
    const naParede = parede ? janelasDoLado(opcao, lado, porParede) : [];
    // do canto para o meio, dos dois cantos (o mais perto de um canto primeiro)
    const posicoes = [];
    for (let s = FOLGA; s + def.largura + FOLGA <= comprimento + 0.01; s += 5) {
      posicoes.push({ inicio: e.a1 + s, canto: Math.min(s, comprimento - s - def.largura) });
    }
    // a segunda peça fica perto da primeira (as duas juntas, como numa bancada só)
    if (perto) {
      const meio = (p) => {
        const k = caixaNoFogo({ eixo: e.eixo, inicio: p.inicio, face: e.face, sentido: e.sentido }, 0, def.largura, 0, def.fundo);
        return Math.hypot((k.x1 + k.x2) / 2 - (perto.x1 + perto.x2) / 2, (k.y1 + k.y2) / 2 - (perto.y1 + perto.y2) / 2);
      };
      for (const p of posicoes) p.canto = meio(p);
    }
    posicoes.sort((a, b) => a.canto - b.canto || a.inicio - b.inicio);
    for (const { inicio } of posicoes) {
      const f = { eixo: e.eixo, inicio, face: e.face, sentido: e.sentido };
      const caixa = caixaNoFogo(f, 0, def.largura, 0, def.fundo);
      if (portas.some((z) => cruza(caixa, z))) continue;
      if (escada.some((z) => cruza(caixa, z, 10))) continue;
      if (ocupados.some((z) => cruza(caixa, z, FOLGA * 2 - 0.01))) continue;
      if (c.bancada && cruza(caixa, { x1: c.bancada.x, y1: c.bancada.y, x2: c.bancada.x + c.bancada.largura, y2: c.bancada.y + c.bancada.comprimento })) continue;
      // longe da janela e da porta da mesma parede (a coifa e a chaminé tapariam)
      const faixa = e.eixo === 'x' ? [caixa.x1 - DA_PORTA, caixa.x2 + DA_PORTA] : [caixa.y1 - DA_PORTA, caixa.y2 + DA_PORTA];
      const [u1, u2] = faixaDaChamine(def);
      const naFrente = naParede.some(({ item: j, deCima }) => {
        const [j1, j2] = e.eixo === 'x' ? [num(j.x1), num(j.x2)] : [num(j.y1), num(j.y2)];
        // nos andares de cima só a chaminé passa na frente
        if (deCima) return j1 < inicio + u2 + DA_PORTA && j2 > inicio + u1 - DA_PORTA;
        return j1 < faixa[1] && j2 > faixa[0];
      });
      if (naFrente) continue;
      return montarFogo(def, c, f, lado, parede, porParede && Boolean(parede));
    }
  }
  return null;
}

/** Onde fica a chaminé ao longo da peça (u1..u2, cm a partir do começo da peça). */
function faixaDaChamine(def) {
  if (def.chamine.forma === 'quadrada') return [(def.largura - def.chamine.lado) / 2, (def.largura + def.chamine.lado) / 2];
  const d = def.chamine.diametro;
  return [def.largura - d - 8, def.largura - 8];
}

function montarFogo(def, c, f, lado, parede, porParede) {
  const caixa = caixaNoFogo(f, 0, def.largura, 0, def.fundo);
  const esp = parede ? Math.max(5, num(parede.espessura, 15)) : 15;
  let chamine;
  if (def.chamine.forma === 'quadrada') {
    const l = def.chamine.lado;
    const u1 = (def.largura - l) / 2;
    chamine = porParede
      ? { ...caixaNoFogo(f, u1, u1 + l, -esp - l, -esp), forma: 'quadrada', por: 'parede' }
      : { ...caixaNoFogo(f, u1, u1 + l, 0, l), forma: 'quadrada', por: 'telhado' };
  } else {
    const d = def.chamine.diametro;
    const u = (faixaDaChamine(def)[0] + faixaDaChamine(def)[1]) / 2;
    const [cx, cy] = pontoNoFogo(f, u, porParede ? -esp - d / 2 - 4 : d / 2 + 6);
    chamine = { x1: cx - d / 2, x2: cx + d / 2, y1: cy - d / 2, y2: cy + d / 2, forma: 'redonda', por: porParede ? 'parede' : 'telhado', x: cx, y: cy, raio: d / 2 };
  }
  return {
    tipo: def.id, nome: def.nome, sigla: def.sigla, descricao: def.descricao,
    pavimento: 0, comodo: String(c.id ?? ''), nomeDoComodo: String(c.nome ?? ''), tipoDoComodo: String(c.tipo ?? ''),
    lado, externa: Boolean(parede), espessuraDaParede: esp,
    eixo: f.eixo, inicio: f.inicio, face: f.face, sentido: f.sentido,
    largura: def.largura, fundo: def.fundo,
    ...caixa,
    chamine,
  };
}

/**
 * Onde vão a churrasqueira e o fogão a lenha na opção de planta (no térreo).
 * @param {object} opcao a opção de planta (gerarPlantas) ou o retângulo do 3D
 * @param {string[]} quais fogosDaObra
 * @returns {object[]} as peças postas: {tipo, nome, sigla, comodo, nomeDoComodo, lado, externa, eixo, inicio, face,
 *   sentido, largura, fundo, x1, y1, x2, y2, chamine: {x1, y1, x2, y2, forma, por}}. A que não coube fica de fora.
 */
export function posicionarFogos(opcao, quais) {
  const lista = (Array.isArray(quais) ? quais : []).filter((id) => Object.hasOwn(FOGOS, id));
  if (!lista.length || !opcao || !Array.isArray(opcao.pavimentos) || !opcao.pavimentos.length) return [];
  const pav = opcao.pavimentos[0];
  const porParede = opcao.pavimentos.length > 1; // o andar de cima por cima: a chaminé sobe por fora
  const candidatos = candidatosDeComodo(pav);
  const postos = [];
  for (const id of ORDEM_DOS_FOGOS.filter((x) => lista.includes(x))) {
    const def = FOGOS[id];
    let posto = null;
    // primeiro o cômodo de quem já entrou (as duas peças juntas), depois a ordem de sempre
    const ordem = postos.length ? [...candidatos.filter((c) => c.id === postos[0].comodo), ...candidatos.filter((c) => c.id !== postos[0].comodo)] : candidatos;
    for (const soDeFora of [true, false]) {
      if (!soDeFora && porParede) break; // no sobrado, só em parede de fora
      for (const c of ordem) {
        posto = porNoComodo(def, c, pav, opcao, postos, { soDeFora, porParede, perto: postos.find((x) => x.comodo === c.id) || null });
        if (posto) break;
      }
      if (posto) break;
    }
    if (posto) postos.push(posto);
  }
  return postos;
}

/**
 * Os símbolos da planta de cada peça (vista de cima), em primitivas que o SVG da planta e os desenhos do estudo sabem
 * desenhar: {forma: 'retangulo'|'circulo'|'linha'|'texto', estilo: 'corpo'|'miolo'|'fina'|'chamine'|'sigla', ...}.
 * @param {object} f uma peça de posicionarFogos
 */
export function simboloDoFogo(f) {
  const s = [];
  s.push({ forma: 'retangulo', estilo: 'corpo', ...caixaNoFogo(f, 0, f.largura, 0, f.fundo) });
  if (f.tipo === 'churrasqueira') {
    // o braseiro com a grelha (linhas para dentro) e a chaminé de tijolo no fundo
    const m = caixaNoFogo(f, 14, f.largura - 14, 12, f.fundo - 8);
    s.push({ forma: 'retangulo', estilo: 'miolo', ...m });
    for (let k = 1; k <= 5; k += 1) {
      const u = 14 + ((f.largura - 28) * k) / 6;
      s.push({ forma: 'linha', estilo: 'fina', pontos: [pontoNoFogo(f, u, 14), pontoNoFogo(f, u, f.fundo - 10)] });
    }
  } else {
    // a chapa de ferro com duas bocas e a porta da fornalha na frente
    const m = caixaNoFogo(f, 8, f.largura - 30, 8, f.fundo - 8);
    s.push({ forma: 'retangulo', estilo: 'miolo', ...m });
    const raio = Math.min(13, (f.largura - 38) / 6);
    for (const u of [8 + (f.largura - 38) * 0.3, 8 + (f.largura - 38) * 0.72]) {
      const [x, y] = pontoNoFogo(f, u, f.fundo * 0.5);
      s.push({ forma: 'circulo', estilo: 'fina', x, y, r: raio });
    }
    s.push({ forma: 'linha', estilo: 'fina', pontos: [pontoNoFogo(f, 20, f.fundo + 4), pontoNoFogo(f, f.largura - 45, f.fundo + 4)] });
  }
  const c = f.chamine;
  if (c.forma === 'quadrada') {
    s.push({ forma: 'retangulo', estilo: 'chamine', x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2 });
    s.push({ forma: 'linha', estilo: 'fina', pontos: [[c.x1, c.y1], [c.x2, c.y2]] });
    s.push({ forma: 'linha', estilo: 'fina', pontos: [[c.x1, c.y2], [c.x2, c.y1]] });
  } else {
    const r = (c.x2 - c.x1) / 2;
    const x = (c.x1 + c.x2) / 2;
    const y = (c.y1 + c.y2) / 2;
    s.push({ forma: 'circulo', estilo: 'chamine', x, y, r });
    const k = r * 0.7;
    s.push({ forma: 'linha', estilo: 'fina', pontos: [[x - k, y - k], [x + k, y + k]] });
    s.push({ forma: 'linha', estilo: 'fina', pontos: [[x - k, y + k], [x + k, y - k]] });
  }
  // a sigla na frente da peça (do lado de dentro do cômodo)
  const [tx, ty] = pontoNoFogo(f, f.largura / 2, f.fundo + 16);
  s.push({ forma: 'texto', estilo: 'sigla', x: tx, y: ty, texto: f.sigla });
  return s;
}

/** As peças pedidas que não couberam na planta (a tela e o 3D dizem). */
export function fogosQueNaoCouberam(quais, postos) {
  const ok = new Set((postos || []).map((f) => f.tipo));
  return (Array.isArray(quais) ? quais : []).filter((id) => Object.hasOwn(FOGOS, id) && !ok.has(id)).map((id) => FOGOS[id].nome);
}

/** As linhas da legenda: "CH: churrasqueira de alvenaria com coifa e chaminé (1,10 × 0,65 m), na Área gourmet". */
export function legendaDosFogos(fogos) {
  const m = (cm) => (cm / 100).toFixed(2).replace('.', ',');
  return (fogos || []).map((f) => ({
    sigla: f.sigla,
    texto: `${f.descricao} (${m(f.largura)} × ${m(f.fundo)} m)${f.nomeDoComodo ? `, ${f.nomeDoComodo.toLowerCase().startsWith('área') || f.nomeDoComodo.toLowerCase().startsWith('varanda') || f.nomeDoComodo.toLowerCase().startsWith('cozinha') ? 'na' : 'em'} ${f.nomeDoComodo}` : ''}${f.chamine.por === 'parede' ? '; a chaminé sai pela parede e sobe por fora' : '; a chaminé passa pelo telhado'}`,
  }));
}

// ───────────────────────── o telhado sobre um ponto ─────────────────────────

function normalDe(pontos) {
  let n = [0, 0, 0];
  for (let i = 0; i < pontos.length; i += 1) {
    const a = pontos[i];
    const b = pontos[(i + 1) % pontos.length];
    n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])];
  }
  const t = Math.hypot(...n) || 1;
  return n.map((v) => v / t);
}

function dentro(px, py, pts) {
  let d = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi) d = !d;
  }
  return d;
}

/**
 * A altura do telhado (a face mais alta que passa por cima do ponto), pelas faces do 3D. null sem telhado ali.
 * @param {Array<{pontos: number[][]}>} faces as faces da camada de cobertura
 */
export function alturaDoTelhadoEm(faces, x, y) {
  let z = null;
  for (const f of faces || []) {
    const pts = f && f.pontos;
    if (!Array.isArray(pts) || pts.length < 3) continue;
    const n = normalDe(pts);
    if (Math.abs(n[2]) < 0.15) continue; // face em pé (oitão, testeira, lado da platibanda)
    if (!dentro(x, y, pts)) continue;
    const [ax, ay, az] = pts[0];
    const zz = az - (n[0] * (x - ax) + n[1] * (y - ay)) / n[2];
    if (z === null || zz > z) z = zz;
  }
  return z;
}

/**
 * A altura da chaminé: o telhado por cima dela (o mais baixo nos quatro cantos, onde ela sai) e o topo, 60 cm acima
 * do ponto mais alto do telhado num raio de 3 m e nunca abaixo de 30 cm acima da cumeeira. null sem telhado por cima.
 * @param {Array<{pontos: number[][]}>} faces
 * @param {{x1: number, y1: number, x2: number, y2: number}} c a chaminé vista de cima
 * @param {number} [minimo] o topo nunca abaixo disto (o topo das paredes, na chaminé por fora)
 * @returns {{saida: number, topo: number}|null}
 */
export function alturaDaChamine(faces, c, minimo = 0) {
  const cantos = [[c.x1, c.y1], [c.x2, c.y1], [c.x1, c.y2], [c.x2, c.y2], [(c.x1 + c.x2) / 2, (c.y1 + c.y2) / 2]];
  const naChamine = cantos.map(([x, y]) => alturaDoTelhadoEm(faces, x, y)).filter((v) => v !== null);
  const cx = (c.x1 + c.x2) / 2;
  const cy = (c.y1 + c.y2) / 2;
  let maior = naChamine.length ? Math.max(...naChamine) : null;
  for (let r = 50; r <= 300; r += 50) {
    for (let k = 0; k < 16; k += 1) {
      const a = (Math.PI * 2 * k) / 16;
      const z = alturaDoTelhadoEm(faces, cx + r * Math.cos(a), cy + r * Math.sin(a));
      if (z !== null && (maior === null || z > maior)) maior = z;
    }
  }
  if (maior === null) return null;
  const saida = naChamine.length ? Math.min(...naChamine) : maior;
  // e passa da cumeeira (do lado de fora a chaminé aparece acima do telhado; puxa melhor a fumaça)
  const cumeeira = Math.max(...faces.flatMap((f) => (f.pontos || []).map((q) => Number(q[2]) || 0)));
  return {
    saida: Math.round(saida),
    topo: Math.round(Math.max(maior + CHAMINE_ACIMA_DO_TELHADO, minimo + CHAMINE_ACIMA_DO_TELHADO, saida + 80, cumeeira + ACIMA_DA_CUMEEIRA)),
  };
}
