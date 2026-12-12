// Separar o imóvel que JÁ EXISTE da ÁREA onde vai a obra (pedido do dono, 06/12/2026, MVP): quando a obra é só
// reforma ou área externa (reforma de banheiro ou de cozinha, ampliação, área gourmet, piscina, garagem, cobertura,
// calçada, muro, cerca, laje, e a área de lazer quando a casa já existe), o que já existe entra só como referência
// (no desenho, cinza, "Já existe") e NÃO entra no orçamento; só a área da obra é calculada.
//
// Puro: sem DOM, sem IndexedDB, sem fetch; roda no Node e no navegador. Não altera a entrada.
// Nenhuma conta nova de custo: o orçamento da área sai de calcularFaixa (ou de custoDoLazer, na área de lazer com a
// casa que já existe), de js/nucleo/calculadora.js; o terreno e a casa saem de terrenoDaEntrada e casaDaEntrada (o
// mesmo jeito da calculadora: trapézio, "só a área" com o formato suposto, o térreo do sobrado).
// Onde a obra fica sai dos modelos (dados/modelos) e de dados/lazer.json, nunca de uma lista escrita à mão, com uma
// exceção pequena (SEM_PISTA_NO_MODELO), que some quando os modelos ganharem o campo "ondeFica".
// A IA não entra aqui: as contas, os lugares e os avisos são das regras do app.

import {
  ATALHOS_DE_TIPO, formaDoModelo, limparEntrada, terrenoDaEntrada, casaDaEntrada, parametrosDaCalculadora,
  planoDoLazer, desenhoDoTerreno, calcularFaixa, custoDoLazer,
} from './calculadora.js';
import { completar } from './estimador.js';
import { lerQuantidade, formatarQuantidade } from './dinheiro.js';

// ───────────────────────── textos ─────────────────────────

/** A linha embaixo do desenho. */
export const TEXTO_DO_ESTUDO = 'Estudo feito pelo app. Não é projeto.';
/** O rótulo do que já existe, no desenho. */
export const NOME_DO_IMOVEL = 'Já existe';
/** A linha do resultado quando o que já existe fica de fora. */
export const TEXTO_FORA_DO_ORCAMENTO = 'O que já existe fica fora do orçamento. Só a área da obra entra na conta.';
/** A legenda das duas cores do desenho. */
export const LEGENDA_DO_IMOVEL = 'Já existe: fica fora do orçamento';
export const LEGENDA_DA_AREA = 'Área da obra: entra no orçamento';

/** Explicações (não são avisos de medida): estrutura só como explicação, com "Confirme com o engenheiro." */
export const NOTAS = Object.freeze({
  sobre: 'O que vai em cima pesa nas paredes e na fundação que já existem. Confirme com o engenheiro.',
  colada: 'A parte nova encosta no que já existe: a ligação das paredes, do telhado e da fundação é estrutura. Confirme com o engenheiro.',
});

// ───────────────────────── onde a obra fica ─────────────────────────

/**
 * Onde a área da obra fica em relação ao que já existe:
 * - 'dentro': reforma dentro do imóvel (banheiro, cozinha);
 * - 'sobre': em cima do imóvel (cobertura, laje);
 * - 'colada': encostada no imóvel, ocupando terreno livre (ampliação);
 * - 'fora': no terreno livre, separada do imóvel (piscina, garagem, área gourmet, calçada);
 * - 'divisa': na volta do terreno (muro, cerca: a conta é pelo comprimento);
 * - 'lazer': casa e sobrado com a casa que já existe: só a área de lazer do resto do terreno entra na conta.
 */
export const ONDE = Object.freeze(['dentro', 'sobre', 'colada', 'fora', 'divisa', 'lazer']);
/** Os valores que um modelo pode trazer no campo "ondeFica" (o 'lazer' sai sozinho de casa e sobrado). */
export const ONDE_NO_MODELO = Object.freeze(['dentro', 'sobre', 'colada', 'fora', 'divisa']);
/** Onde o imóvel existe sempre (a obra é nele ou nele encostada): a tela não pergunta. */
const IMOVEL_SEMPRE = Object.freeze(['dentro', 'sobre', 'colada']);

// O prefixo das reformas é o do atalho "Reforma" da calculadora (o mesmo jeito de achar os tipos de reforma). Lido na
// hora da chamada, não ao carregar o módulo: assim nada quebra se calculadora.js um dia importar este arquivo.
const prefixoDaReforma = () => (ATALHOS_DE_TIPO.find((a) => a.chave === 'reforma') || {}).prefixo || 'reforma-';

// Os tipos da lista do dono que os modelos de hoje não dizem onde ficam (nem pelo nome, nem pelas medidas, nem por
// dados/lazer.json). Sai daqui quando o modelo ganhar "ondeFica" (o campo do modelo vale mais que esta lista).
const SEM_PISTA_NO_MODELO = Object.freeze({ ampliacao: 'colada', cobertura: 'sobre', laje: 'sobre' });

function ehObjeto(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Casa e sobrado: o modelo de moradia (a referência de área por quarto) com a construção e o terreno juntos. Garagem,
 * área gourmet, ampliação e galpão também têm os dois blocos de medida, mas não são moradia.
 */
function ehMoradia(modelo, forma) {
  return Boolean(forma && forma.casa && ehObjeto(modelo.areaPorQuarto));
}

/**
 * Onde fica a obra de um tipo, lido do modelo (e de dados/lazer.json). null: o tipo não é "só reforma ou área
 * externa" (galpão, curral, fossa...).
 * Ordem: o campo "ondeFica" do modelo; o prefixo das reformas → 'dentro'; a medida de perímetro do modelo (muro,
 * cerca) → 'divisa'; casa e sobrado (moradia com a construção e o terreno) → 'lazer'; modelo usado por um item da área
 * de lazer (dados/lazer.json: piscina, garagem, área gourmet, calçada) → 'fora'; os que sobram da lista do dono
 * (SEM_PISTA_NO_MODELO: ampliação, cobertura, laje).
 * @param {object} modelo dados/modelos/<tipo>.json
 * @param {object|null} [lazer] dados/lazer.json (sem ele, os tipos da área de lazer não são achados)
 * @returns {null|{onde: string, origem: 'modelo'|'casa'|'reforma'|'perimetro'|'lazer'|'lista', imovel: 'sempre'|'perguntar'}}
 */
export function ondeFicaAObra(modelo, lazer = null) {
  if (!ehObjeto(modelo) || typeof modelo.tipo !== 'string' || !modelo.tipo) return null;
  const com = (onde, origem) => ({ onde, origem, imovel: IMOVEL_SEMPRE.includes(onde) ? 'sempre' : 'perguntar' });
  if (ONDE_NO_MODELO.includes(modelo.ondeFica)) return com(modelo.ondeFica, 'modelo');
  const forma = formaDoModelo(modelo);
  if (modelo.tipo.startsWith(prefixoDaReforma())) return com('dentro', 'reforma');
  if (forma && forma.perimetro) return com('divisa', 'perimetro');
  if (ehMoradia(modelo, forma)) return com('lazer', 'casa');
  const itens = ehObjeto(lazer) && Array.isArray(lazer.itens) ? lazer.itens : [];
  if (itens.some((i) => ehObjeto(i) && i.modelo === modelo.tipo)) return com('fora', 'lazer');
  if (Object.hasOwn(SEM_PISTA_NO_MODELO, modelo.tipo)) return com(SEM_PISTA_NO_MODELO[modelo.tipo], 'lista');
  return null;
}

/**
 * Os tipos de obra que separam o que já existe da área da obra, pelo nome.
 * @param {object[]} modelos dados/modelos
 * @param {object|null} [lazer] dados/lazer.json
 * @returns {Array<{tipo: string, nome: string, onde: string, origem: string, imovel: 'sempre'|'perguntar'}>}
 */
export function tiposComImovel(modelos, lazer = null) {
  return (Array.isArray(modelos) ? modelos : [])
    .map((m) => {
      const jeito = ondeFicaAObra(m, lazer);
      return jeito ? { tipo: m.tipo, nome: String(m.nome || m.tipo), ...jeito } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * A pergunta "A casa já existe?" quando o tipo pede (a obra pode ser num terreno vazio). null quando o imóvel existe
 * sempre (reforma, cobertura, laje, ampliação) ou o tipo não separa.
 * @returns {null|{texto: string, opcoes: Array<{valor: 'sim'|'nao', rotulo: string}>}}
 */
export function perguntaDaCasa(modelo, lazer = null) {
  const jeito = ondeFicaAObra(modelo, lazer);
  if (!jeito || jeito.imovel === 'sempre') return null;
  return {
    texto: 'A casa já existe?',
    opcoes: [
      { valor: 'sim', rotulo: 'Sim, já existe' },
      { valor: 'nao', rotulo: jeito.onde === 'lazer' ? 'Não, vou construir' : 'Não, o terreno está vazio' },
    ],
  };
}

// ───────────────────────── os campos do que já existe ─────────────────────────

/**
 * Os campos novos da calculadora (ficam em entrada.valores, como texto, junto dos outros). As distâncias são a partir
 * da frente do terreno (a rua) e do lado esquerdo de quem olha da rua. Faixas iguais às da construção nos modelos.
 */
export const CAMPOS_DO_IMOVEL = Object.freeze([
  Object.freeze({ campo: 'imovelLargura', rotulo: 'Largura do que já existe', curto: 'Largura', unidade: 'm', minimo: 2, maximo: 100 }),
  Object.freeze({ campo: 'imovelComprimento', rotulo: 'Comprimento do que já existe', curto: 'Comprimento', unidade: 'm', minimo: 2, maximo: 100 }),
  Object.freeze({ campo: 'imovelArea', rotulo: 'Área construída que já existe', curto: 'Área construída', unidade: 'm²', minimo: 4, maximo: 5000 }),
  Object.freeze({ campo: 'imovelAndares', rotulo: 'Andares do que já existe', curto: 'Andares', unidade: '', minimo: 1, maximo: 4, inteiro: true, padrao: 1 }),
  Object.freeze({ campo: 'imovelDaFrente', rotulo: 'Da frente do terreno até o que já existe', curto: 'Da frente até ele', unidade: 'm', minimo: 0, maximo: 2000 }),
  Object.freeze({ campo: 'imovelDoLado', rotulo: 'Do lado esquerdo do terreno até o que já existe', curto: 'Do lado esquerdo até ele', unidade: 'm', minimo: 0, maximo: 2000 }),
  Object.freeze({ campo: 'areaDaFrente', rotulo: 'Da frente do terreno até a obra', curto: 'Da frente até a obra', unidade: 'm', minimo: 0, maximo: 2000 }),
  Object.freeze({ campo: 'areaDoLado', rotulo: 'Do lado esquerdo do terreno até a obra', curto: 'Do lado esquerdo até a obra', unidade: 'm', minimo: 0, maximo: 2000 }),
]);
const DEF = new Map(CAMPOS_DO_IMOVEL.map((d) => [d.campo, d]));

/**
 * As duas marcas novas da entrada, limpas (para limparEntrada da calculadora guardar junto):
 * casaExiste (true/false: a resposta de "A casa já existe?"; sem resposta, não vem) e imovelSoArea ("Sei só a área"
 * do que já existe).
 * @returns {{casaExiste?: boolean, imovelSoArea?: true}}
 */
export function limparDoImovel(entrada) {
  const e = ehObjeto(entrada) ? entrada : {};
  const saida = {};
  if (e.casaExiste === true || e.casaExiste === false) saida.casaExiste = e.casaExiste;
  if (e.imovelSoArea === true) saida.imovelSoArea = true;
  return saida;
}

/** A entrada sem nada do que já existe (as marcas e os campos novos): o que a calculadora usa para a conta. */
export function entradaSemImovel(entrada) {
  const e = ehObjeto(entrada) ? entrada : {};
  const { casaExiste, imovelSoArea, ...resto } = e;
  const valores = ehObjeto(e.valores) ? Object.fromEntries(Object.entries(e.valores).filter(([campo]) => !DEF.has(campo))) : {};
  return { ...resto, valores };
}

// O modelo só do terreno e do que já existe: o mesmo formato dos modelos de casa (construção + terreno), para ler o
// terreno e o imóvel pelas mesmas funções da calculadora (terrenoDaEntrada, casaDaEntrada).
const MODELO_DO_IMOVEL = Object.freeze({
  tipo: 'imovel-que-ja-existe',
  campos: Object.freeze([
    ...['imovelLargura', 'imovelComprimento', 'imovelArea', 'terrenoLargura', 'terrenoComprimento', 'terrenoArea']
      .map((campo) => Object.freeze({ campo, tipo: 'numero' })),
    Object.freeze({ campo: 'imovelAndares', tipo: 'inteiro', padrao: 1, minimo: 1, maximo: 4 }),
  ]),
  medidas: Object.freeze({
    terreno: Object.freeze({ largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' }),
    construcao: Object.freeze({ largura: 'imovelLargura', comprimento: 'imovelComprimento', area: 'imovelArea', andares: 'imovelAndares' }),
  }),
});

const TAMANHO_DO_TEXTO = 12;
const QUASE = 1e-6;
const arred = (n, casas = 2) => Number(Number(n).toFixed(casas));
const meioPraBaixo = (n) => Math.floor(n * 2 + QUASE) / 2;
const m2 = (n) => `${formatarQuantidade(n, 2)} m²`;
const metros = (n) => `${formatarQuantidade(n, 2)} m`;

function faixaDoCampo(def) {
  const unidade = def.unidade ? ` ${def.unidade}` : '';
  return `de ${formatarQuantidade(def.minimo)} a ${formatarQuantidade(def.maximo)}${unidade}`;
}

/** Os campos do que já existe que a pessoa preencheu, lidos e conferidos (o que não serve vira aviso e não entra). */
function lerCampos(valores) {
  const lidos = {};
  const avisos = [];
  for (const def of CAMPOS_DO_IMOVEL) {
    const bruto = valores[def.campo];
    const texto = typeof bruto === 'number' ? (Number.isFinite(bruto) ? String(bruto) : '') : String(bruto ?? '').trim().slice(0, TAMANHO_DO_TEXTO);
    if (!texto) continue;
    const n = typeof bruto === 'number' ? bruto : lerQuantidade(texto);
    if (n === null || !Number.isFinite(n)) {
      avisos.push({ codigo: 'nao-lido', campo: def.campo, texto: `Não deu para ler o número em: ${def.rotulo}. Use só algarismos, como 8 ou 12,5.` });
      continue;
    }
    const valor = def.inteiro ? Math.round(n) : n;
    if (valor < def.minimo || valor > def.maximo) {
      avisos.push({ codigo: 'fora-da-faixa', campo: def.campo, texto: `${def.rotulo}: o app aceita ${faixaDoCampo(def)}.` });
      continue;
    }
    lidos[def.campo] = valor;
  }
  return { lidos, avisos };
}

/** Os espaços do desenho (os mesmos de dados/lazer.json, "espacos"; referência de conforto, não regra). */
function espacosDe(lazer) {
  const e = ehObjeto(lazer) && ehObjeto(lazer.espacos) ? lazer.espacos : {};
  const n = (v, inicial) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : inicial);
  return { passagem: n(e.passagem, 1), divisa: n(e.divisa, 0.5), frenteDaCasa: n(e.frenteDaCasa, 2) };
}

// ───────────────────────── geometria (metros; x da esquerda para a direita de quem olha da rua, y da frente) ──────

function larguraNoFundo(terreno, y) {
  return terreno.frente + ((terreno.fundo - terreno.frente) * y) / terreno.comprimento;
}
const larguraMaior = (terreno) => Math.max(terreno.frente, terreno.fundo);
const esquerdaDoLote = (terreno, y) => (larguraMaior(terreno) - larguraNoFundo(terreno, y)) / 2;

/** O retângulo r ({x, y, w, c}) cabe no terreno, com a margem m das divisas? */
function cabeNoLote(terreno, r, m = 0) {
  if (r.y < m - QUASE || r.y + r.c > terreno.comprimento - m + QUASE || r.x < -QUASE) return false;
  for (const y of [r.y, Math.min(r.y + r.c, terreno.comprimento)]) {
    const esq = esquerdaDoLote(terreno, y);
    if (r.x < esq + m - QUASE || r.x + r.w > esq + larguraNoFundo(terreno, y) - m + QUASE) return false;
  }
  return true;
}

/** Os dois retângulos se cobrem (encostar não conta)? folga: a distância que tem de sobrar entre eles. */
function sobrepoe(a, b, folga = 0) {
  return a.x < b.x + b.w + folga - QUASE && b.x < a.x + a.w + folga - QUASE
    && a.y < b.y + b.c + folga - QUASE && b.y < a.y + a.c + folga - QUASE;
}

const dentroDe = (r, fora) => r.x >= fora.x - QUASE && r.y >= fora.y - QUASE && r.x + r.w <= fora.x + fora.w + QUASE && r.y + r.c <= fora.y + fora.c + QUASE;

/**
 * Onde o que já existe fica: na posição que a pessoa deu, ou como a calculadora desenha a casa (perto da frente, um
 * pedaço de quintal na frente quando dá, no meio da largura; virado se precisar). null quando não cabe.
 */
function colocarImovel(terreno, im, lidos, espacos) {
  const L = terreno.comprimento;
  const naFrente = (c) => Math.min(espacos.frenteDaCasa, meioPraBaixo(Math.max(0, (L - c) * 0.1)));
  const dada = lidos.imovelDaFrente !== undefined || lidos.imovelDoLado !== undefined;
  if (dada) {
    const y = lidos.imovelDaFrente !== undefined ? lidos.imovelDaFrente : naFrente(im.comprimento);
    const x = lidos.imovelDoLado !== undefined ? esquerdaDoLote(terreno, y) + lidos.imovelDoLado : (larguraMaior(terreno) - im.largura) / 2;
    const r = { x: arred(x), y: arred(y), w: im.largura, c: im.comprimento };
    return { lugar: r, dada: true, cabe: cabeNoLote(terreno, r) };
  }
  for (const [w, c] of [[im.largura, im.comprimento], [im.comprimento, im.largura]]) {
    for (const y of [naFrente(c), 0]) {
      const r = { x: arred((larguraMaior(terreno) - w) / 2), y, w, c };
      if (cabeNoLote(terreno, r)) return { lugar: r, dada: false, cabe: true };
    }
  }
  return null;
}

/**
 * Um lugar para a área da obra no terreno livre: atrás do que já existe, dos lados, na frente e, por fim, o primeiro
 * que couber do fundo para a frente. folga: a distância até o que já existe (0 na ampliação, encostada); margem: a
 * distância das divisas. null quando não cabe.
 */
function lugarLivre(terreno, imovel, tam, { folga, margem }) {
  const W = larguraMaior(terreno);
  const L = terreno.comprimento;
  const jeitos = tam.largura === tam.comprimento ? [[tam.largura, tam.comprimento]] : [[tam.largura, tam.comprimento], [tam.comprimento, tam.largura]];
  const serve = (r) => cabeNoLote(terreno, r, margem) && !(imovel && sobrepoe(r, imovel, folga > 0 ? folga : 0));
  const candidatos = [];
  for (const [w, c] of jeitos) {
    if (imovel) {
      candidatos.push({ x: imovel.x + (imovel.w - w) / 2, y: imovel.y + imovel.c + folga, w, c });
      candidatos.push({ x: imovel.x, y: imovel.y + imovel.c + folga, w, c });
      candidatos.push({ x: imovel.x + imovel.w + folga, y: imovel.y, w, c });
      candidatos.push({ x: imovel.x - folga - w, y: imovel.y, w, c });
      candidatos.push({ x: imovel.x + (imovel.w - w) / 2, y: imovel.y - folga - c, w, c });
    } else {
      candidatos.push({ x: (W - w) / 2, y: L - margem - c, w, c });
    }
  }
  for (const r of candidatos) if (serve(r)) return { x: arred(r.x), y: arred(r.y), w: r.w, c: r.c };
  if (folga === 0 && imovel) return null; // encostada: só nos quatro lados do que já existe
  // Do fundo para a frente, da esquerda para a direita, num passo que não passa de umas 60 posições por lado.
  const passo = Math.max(0.5, Math.ceil((Math.max(W, L) / 60) * 2) / 2);
  for (const [w, c] of jeitos) {
    for (let y = meioPraBaixo(L - margem - c); y >= margem - QUASE; y -= passo) {
      for (let x = margem; x + w <= W - margem + QUASE; x += passo) {
        const r = { x: arred(x), y: arred(y), w, c };
        if (serve(r)) return r;
      }
    }
  }
  return null;
}

/** O perímetro do terreno (a volta): frente, fundo e os dois lados (no trapézio, inclinados). */
function perimetroDoLote(terreno) {
  const lado = Math.sqrt(terreno.comprimento ** 2 + ((terreno.frente - terreno.fundo) / 2) ** 2);
  return arred(terreno.frente + terreno.fundo + 2 * lado, 2);
}

/** A volta do terreno, da ponta esquerda da frente, pela frente, lado direito, fundo e lado esquerdo. */
function cantosDoLote(terreno) {
  const W = larguraMaior(terreno);
  const L = terreno.comprimento;
  const esq0 = (W - terreno.frente) / 2;
  const esqL = (W - terreno.fundo) / 2;
  return [[esq0, 0], [esq0 + terreno.frente, 0], [esqL + terreno.fundo, L], [esqL, L], [esq0, 0]];
}

/** O trecho da volta do terreno com o comprimento dado (muro ou cerca), a partir da ponta esquerda da frente. */
function trechoDaVolta(terreno, comprimento) {
  const cantos = cantosDoLote(terreno);
  const pontos = [cantos[0]];
  let falta = comprimento;
  for (let i = 1; i < cantos.length && falta > QUASE; i += 1) {
    const [x0, y0] = cantos[i - 1];
    const [x1, y1] = cantos[i];
    const lado = Math.hypot(x1 - x0, y1 - y0);
    if (lado <= falta + QUASE) {
      pontos.push([x1, y1]);
      falta -= lado;
    } else {
      const t = falta / lado;
      pontos.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      falta = 0;
    }
  }
  return pontos.map(([x, y]) => [arred(x), arred(y)]);
}

// ───────────────────────── a área da obra ─────────────────────────

/**
 * As medidas da área da obra como a calculadora lê (completar do estimador): a área, os lados quando a pessoa deu
 * (senão o formato suposto, do mesmo jeito da casa com "só a área") e o perímetro do muro e da cerca.
 */
function medidasDaObra(e, modelo) {
  const forma = formaDoModelo(modelo);
  const { parametros, presumidos } = parametrosDaCalculadora(e, modelo);
  const conferido = completar(parametros, modelo);
  const p = conferido.parametros;
  const defs = new Set((modelo.campos || []).map((c) => c.campo));
  const campoArea = forma && forma.lados ? forma.lados.area : (defs.has('area') ? 'area' : null);
  const lido = (campo) => (campo && typeof p[campo] === 'number' && p[campo] > 0 && !conferido.naoLido.includes(campo) ? p[campo] : null);
  const perimetro = forma && forma.perimetro ? lido(forma.perimetro) : null;
  const area = lido(campoArea);
  let lados = null;
  if (forma && forma.lados && !e.soArea) {
    const l = lido(forma.lados.largura);
    const c = lido(forma.lados.comprimento);
    if (l && c) lados = { largura: Math.min(l, c), comprimento: Math.max(l, c), suposta: false };
  }
  if (!lados && area) {
    const suposta = casaDaEntrada({ soArea: true, valores: { imovelArea: area } }, MODELO_DO_IMOVEL);
    if (suposta) lados = { largura: suposta.largura, comprimento: suposta.comprimento, suposta: true };
  }
  // A faixa do modelo (completar, do estimador) troca o número fora dela pelo limite. O resultado diz (foraDaFaixa,
  // com o número dado) para ninguém receber o limite achando que é a medida da pessoa.
  const dado = (campo) => (campo && typeof parametros[campo] === 'number' && Number.isFinite(parametros[campo]) ? parametros[campo] : null);
  const ajustados = new Set(conferido.ajustado || []);
  const foraDaFaixa = {};
  if (campoArea && ajustados.has(campoArea)) {
    const l = forma && forma.lados ? dado(forma.lados.largura) : null;
    const c = forma && forma.lados ? dado(forma.lados.comprimento) : null;
    const original = dado(campoArea) !== null ? dado(campoArea) : (l && c ? l * c : null);
    if (original !== null) foraDaFaixa.area = arred(original);
  }
  if (forma && forma.perimetro && ajustados.has(forma.perimetro) && dado(forma.perimetro) !== null) foraDaFaixa.perimetro = arred(dado(forma.perimetro));
  return {
    area: area !== null ? arred(area) : (lados ? arred(lados.largura * lados.comprimento) : null),
    largura: lados ? lados.largura : null,
    comprimento: lados ? lados.comprimento : null,
    suposta: lados ? lados.suposta : false,
    perimetro: perimetro !== null ? arred(perimetro) : null,
    perimetroDoTerreno: Boolean(forma && forma.perimetro && presumidos.includes(forma.perimetro)),
    foraDaFaixa: Object.keys(foraDaFaixa).length ? foraDaFaixa : null,
    parametros,
  };
}

/**
 * A medida dada fora do que o app aceita para o tipo: o orçamento fica com o limite (ajustada) e guarda o número dado
 * (pedida). O aviso diz; a calculadora recusa o mesmo número (fora-da-faixa).
 */
function marcarForaDaFaixa(obra, orcamento, nomeDoTipo) {
  if (!obra.foraDaFaixa) return [];
  orcamento.ajustada = true;
  orcamento.pedida = { ...obra.foraDaFaixa };
  const tipo = nomeDoTipo.toLocaleLowerCase('pt-BR');
  const dada = obra.foraDaFaixa.area !== undefined ? m2(obra.foraDaFaixa.area) : metros(obra.foraDaFaixa.perimetro);
  const limite = obra.foraDaFaixa.area !== undefined ? m2(obra.area) : metros(obra.perimetro);
  return [aviso('fora-da-faixa-do-tipo', `A medida que você deu (${dada}) está fora do que o app aceita para ${tipo}. O orçamento ficaria com ${limite}. Confira a medida.`)];
}

/**
 * O que já existe, lido: área construída, no chão, andares, lados e se o formato foi suposto. Só a área (com a marca
 * "Sei só a área", ou sem os dois lados): o formato é suposto do mesmo jeito da casa da calculadora.
 */
function imovelLido(lidos, marcaSoArea) {
  const valores = {};
  for (const campo of ['imovelLargura', 'imovelComprimento', 'imovelArea', 'imovelAndares']) if (lidos[campo] !== undefined) valores[campo] = lidos[campo];
  const temLados = lidos.imovelLargura !== undefined && lidos.imovelComprimento !== undefined;
  const soArea = lidos.imovelArea !== undefined && (marcaSoArea === true || !temLados);
  const casa = casaDaEntrada({ soArea, valores }, MODELO_DO_IMOVEL);
  if (!casa) return null;
  return {
    area: soArea ? arred(lidos.imovelArea) : arred(casa.projecao * casa.andares),
    projecao: casa.projecao,
    andares: casa.andares,
    largura: casa.largura,
    comprimento: casa.comprimento,
    suposto: casa.suposta,
  };
}

function aviso(codigo, texto) {
  return { codigo, texto };
}

/**
 * O terreno lido do jeito que a calculadora e a tela leem no tipo: com "Tenho a medida do terreno" (comTerreno), ou
 * sempre quando o formulário mostra o bloco do terreno à vista (forma.casa). Os campos são os mesmos em todo tipo
 * (terrenoLargura, terrenoComprimento...), lidos pelo MODELO_DO_IMOVEL.
 * "O fundo é diferente da frente" (fundoDiferente, terrenoFundo) e "Sei só a área do terreno" (terrenoSoArea,
 * terrenoArea) só valem onde a tela mostra esses botões e a conta da calculadora lê essas marcas: nos tipos com o
 * bloco do terreno à vista. Nos outros (muro, cerca, piscina, calçada, reforma...), a tela mostra só largura ×
 * comprimento; as marcas e os valores que ficaram de outro tipo (calc-tipo guarda tudo ao trocar) não valem aqui.
 */
function terrenoDoTipo(e, modelo, lazer) {
  const forma = formaDoModelo(modelo);
  const aVista = Boolean(forma && forma.casa);
  if (!e.comTerreno && !aVista) return null;
  const entrada = aVista ? e : { ...e, fundoDiferente: false, terrenoSoArea: false };
  return terrenoDaEntrada(entrada, MODELO_DO_IMOVEL, lazer);
}

// ───────────────────────── separar ─────────────────────────

/**
 * Separa o que já existe da área da obra.
 * @param {object} entrada a entrada da calculadora (limparEntrada) com as marcas novas: casaExiste, imovelSoArea, e os
 *   campos de CAMPOS_DO_IMOVEL em `valores`. O terreno: os mesmos campos da calculadora (terrenoLargura,
 *   terrenoComprimento, terrenoFundo com fundoDiferente, terrenoArea com terrenoSoArea); fora de casa e sobrado, só com
 *   comTerreno ("Tenho a medida do terreno").
 * @param {object} modelo o modelo do tipo
 * @param {object|null} [lazer] dados/lazer.json
 * @returns {{ok: false, motivo: 'nao-se-aplica'}
 *   | {ok: true, tipo: string, nomeDoTipo: string, onde: string, origem: string, imovelSempre: boolean,
 *      pergunta: object|null, respondida: boolean, separa: boolean, terreno: object|null, imovel: object|null,
 *      area: object|null, plano: object|null, orcamento: object, livre: number|null, sobra: number|null,
 *      avisos: Array<{codigo: string, texto: string, campo?: string}>, notas: string[], texto: string}}
 *   separa: o que já existe fica fora do orçamento (imóvel que existe sempre, ou "Sim, já existe").
 *   imovel: {area (construída), projecao (no chão), andares, largura, comprimento, suposto, lugar: {x, y, w, c}|null,
 *     noOrcamento: false}; area: a área da obra {area, largura, comprimento, suposta, perimetro, lugar, trecho};
 *   orcamento: o que entra na conta: {entra: 'area'|'perimetro'|'itens', area, perimetro, parametros, itens};
 *   livre: m² do terreno sem o que já existe (no chão); sobra: o livre depois da obra (m²). Tudo em metros, 2 casas.
 */
export function separar(entrada, modelo, lazer = null) {
  const jeito = ondeFicaAObra(modelo, lazer);
  if (!jeito) return { ok: false, motivo: 'nao-se-aplica' };
  const marcas = limparDoImovel(entrada);
  const e = limparEntrada(ehObjeto(entrada) ? entrada : {});
  const imovelSempre = jeito.imovel === 'sempre';
  const separa = imovelSempre || marcas.casaExiste === true;
  const base = {
    ok: true,
    tipo: modelo.tipo,
    nomeDoTipo: String(modelo.nome || modelo.tipo),
    onde: jeito.onde,
    origem: jeito.origem,
    imovelSempre,
    pergunta: perguntaDaCasa(modelo, lazer),
    respondida: marcas.casaExiste !== undefined,
    separa,
    texto: TEXTO_DO_ESTUDO,
  };
  if (jeito.onde === 'lazer') return separarLazer(base, e, modelo, lazer);

  const obra = medidasDaObra(e, modelo);
  const orcamento = {
    entra: jeito.onde === 'divisa' ? 'perimetro' : 'area',
    area: jeito.onde === 'divisa' ? null : obra.area,
    perimetro: obra.perimetro,
    parametros: obra.parametros,
    itens: [],
  };
  const daFaixa = marcarForaDaFaixa(obra, orcamento, base.nomeDoTipo);
  if (!separa) {
    return { ...base, terreno: null, imovel: null, area: null, plano: null, orcamento, livre: null, sobra: null, avisos: daFaixa, notas: [] };
  }

  const espacos = espacosDe(lazer);
  const { lidos, avisos } = lerCampos(e.valores);
  avisos.push(...daFaixa);
  const terreno = terrenoDoTipo(e, modelo, lazer);
  const imovel = imovelLido(lidos, marcas.imovelSoArea);
  const notas = NOTAS[jeito.onde] ? [NOTAS[jeito.onde]] : [];
  // Sem o tamanho do que já existe, o app não sabe quanto do terreno está livre: a linha do livre some (livre e sobra
  // ficam null, abaixo) e o aviso pede a medida, do mesmo jeito do 'falta-medida' da área de lazer.
  if (terreno && !imovel) avisos.push(aviso('falta-medida-do-imovel', 'Para ver o espaço livre, diga a medida do que já existe.'));

  // O que já existe no terreno.
  let lugarDoImovel = null;
  if (imovel && terreno) {
    if (imovel.projecao > terreno.area + QUASE) avisos.push(aviso('imovel-maior-que-o-terreno', `O que já existe (${m2(imovel.projecao)} no chão) é maior que o terreno (${m2(terreno.area)}). Confira as medidas.`));
    let posto = colocarImovel(terreno, imovel, lidos, espacos);
    if (posto && posto.dada && !posto.cabe) {
      // A distância dada tira o imóvel do terreno: o aviso diz, e o desenho fica com o lugar de sempre.
      avisos.push(aviso('imovel-fora-do-terreno', 'Pela distância que você deu, o que já existe sai do terreno. Confira as distâncias.'));
      posto = colocarImovel(terreno, imovel, {}, espacos);
    }
    if (!posto && imovel.projecao <= terreno.area + QUASE) {
      avisos.push(aviso('imovel-nao-cabe', 'Pelas medidas, o que já existe não cabe no terreno. Confira a largura e o comprimento.'));
    }
    lugarDoImovel = posto ? posto.lugar : null;
  } else if (imovel) {
    // Sem o terreno: o desenho fica só com o que já existe e a obra.
    lugarDoImovel = { x: 0, y: 0, w: imovel.largura, c: imovel.comprimento };
  }

  // A área da obra.
  const area = { area: obra.area, largura: obra.largura, comprimento: obra.comprimento, suposta: obra.suposta, perimetro: obra.perimetro, lugar: null, trecho: null };
  const tam = obra.largura && obra.comprimento ? { largura: obra.largura, comprimento: obra.comprimento } : null;
  const obraDada = lidos.areaDaFrente !== undefined || lidos.areaDoLado !== undefined;
  const livre = terreno && imovel ? arred(Math.max(0, terreno.area - imovel.projecao)) : null;
  let sobra = livre;
  // O desenho não cabe a obra inteira (maior que o que já existe, ou que a volta do terreno): o desenho fica até o
  // limite, mas o resultado diz (ajustada) e guarda a medida dada (pedida). A conta usa sempre a medida dada.
  let pedida = null;

  if (jeito.onde === 'dentro' || jeito.onde === 'sobre') {
    if (jeito.onde === 'dentro' && imovel && obra.area !== null && obra.area > imovel.area + QUASE) {
      avisos.push(aviso('maior-que-o-imovel', `A área da reforma (${m2(obra.area)}) é maior que a área construída que já existe (${m2(imovel.area)}). Confira as medidas.`));
    }
    if (lugarDoImovel && tam) {
      const im = lugarDoImovel;
      let r = null;
      if (jeito.onde === 'sobre') {
        const pedido = arred(obra.area / im.w);
        const c = Math.min(im.c, pedido);
        r = { x: im.x, y: arred(im.y + im.c - c), w: im.w, c };
        if (pedido > im.c + QUASE) pedida = { largura: im.w, comprimento: pedido };
      } else if (obraDada && terreno) {
        const y = lidos.areaDaFrente !== undefined ? lidos.areaDaFrente : im.y + im.c - Math.min(tam.comprimento, im.c);
        const x = lidos.areaDoLado !== undefined ? esquerdaDoLote(terreno, y) + lidos.areaDoLado : im.x;
        const dada = { x: arred(x), y: arred(y), w: Math.min(tam.largura, im.w), c: Math.min(tam.comprimento, im.c) };
        // Fora do que já existe pela distância dada: o aviso diz, e o desenho fica com o canto de sempre.
        if (dentroDe(dada, im)) {
          r = dada;
          if (tam.largura > im.w + QUASE || tam.comprimento > im.c + QUASE) pedida = { largura: tam.largura, comprimento: tam.comprimento };
        } else avisos.push(aviso('fora-do-imovel', 'Pela distância que você deu, a reforma sai do que já existe. Confira as distâncias.'));
      }
      if (!r) {
        // Num canto do fundo do que já existe (o lugar de verdade não muda a conta).
        const [w, c] = tam.largura <= im.w && tam.comprimento <= im.c ? [tam.largura, tam.comprimento] : [tam.comprimento, tam.largura];
        const ww = Math.min(w, im.w);
        const cc = Math.min(c, im.c);
        r = { x: im.x, y: arred(im.y + im.c - cc), w: ww, c: cc };
        if (ww < w - QUASE || cc < c - QUASE) pedida = { largura: w, comprimento: c };
      }
      area.lugar = r;
    }
  } else if (jeito.onde === 'divisa') {
    if (terreno && obra.perimetro !== null) {
      const volta = perimetroDoLote(terreno);
      if (obra.perimetro > volta + 0.01) avisos.push(aviso('maior-que-a-volta', `A medida da obra (${metros(obra.perimetro)}) passa da volta do terreno (${metros(volta)}). Confira as medidas.`));
      area.trecho = { pontos: trechoDaVolta(terreno, Math.min(obra.perimetro, volta)), metros: arred(Math.min(obra.perimetro, volta)), volta };
      if (obra.perimetro > volta + 0.01) pedida = { perimetro: obra.perimetro };
    }
  } else {
    // 'fora' e 'colada': ocupam terreno livre.
    if (livre !== null && obra.area !== null) {
      if (obra.area > livre + QUASE) {
        avisos.push(aviso('maior-que-o-livre', `A área da obra (${m2(obra.area)}) é maior que o espaço livre do terreno (${m2(livre)}). Confira as medidas.`));
      }
      sobra = arred(Math.max(0, livre - obra.area));
    }
    if (tam && (terreno || lugarDoImovel)) {
      const colada = jeito.onde === 'colada';
      const procurar = () => lugarLivre(terreno, lugarDoImovel, tam, { folga: colada ? 0 : espacos.passagem, margem: colada ? 0 : espacos.divisa })
        || (colada ? null : lugarLivre(terreno, lugarDoImovel, tam, { folga: 0, margem: 0 }));
      let dadaServe = false;
      if (obraDada && terreno) {
        const y = lidos.areaDaFrente !== undefined ? lidos.areaDaFrente : (lugarDoImovel ? lugarDoImovel.y + lugarDoImovel.c + espacos.passagem : 0);
        const x = lidos.areaDoLado !== undefined ? esquerdaDoLote(terreno, y) + lidos.areaDoLado : (larguraMaior(terreno) - tam.largura) / 2;
        const r = { x: arred(x), y: arred(y), w: tam.largura, c: tam.comprimento };
        if (!cabeNoLote(terreno, r)) {
          // Fora do terreno: o aviso diz, e o desenho procura um lugar livre.
          avisos.push(aviso('obra-fora-do-terreno', 'Pela distância que você deu, a obra sai do terreno. Confira as distâncias.'));
        } else {
          // Dentro do terreno: o desenho mostra onde a pessoa disse, mesmo em cima do que já existe (o aviso explica).
          if (lugarDoImovel && sobrepoe(r, lugarDoImovel)) avisos.push(aviso('em-cima-do-imovel', 'Pela distância que você deu, a obra fica em cima do que já existe. Confira as distâncias.'));
          area.lugar = r;
          dadaServe = true;
        }
      }
      if (!dadaServe && terreno) {
        area.lugar = procurar();
        if (!area.lugar && !avisos.some((a) => a.codigo === 'maior-que-o-livre')) {
          avisos.push(aviso('sem-lugar', colada
            ? 'Pelas medidas, a ampliação não coube encostada no que já existe, dentro do terreno. Confira as medidas.'
            : 'Pelas medidas, a obra não coube inteira no espaço livre do desenho. Confira as medidas.'));
        }
      } else if (!dadaServe) {
        // Sem o terreno: atrás do que já existe (encostada, na ampliação).
        const im = lugarDoImovel;
        area.lugar = { x: arred(im.x + (im.w - tam.largura) / 2), y: arred(im.y + im.c + (colada ? 0 : espacos.passagem)), w: tam.largura, c: tam.comprimento };
      }
    }
  }

  if (pedida) {
    area.ajustada = true;
    area.pedida = pedida;
    // Quando nenhum aviso já fala do tamanho, este diz que o desenho não é do tamanho dado.
    const jaDiz = ['maior-que-o-imovel', 'maior-que-a-volta'];
    if (pedida.largura !== undefined && !avisos.some((a) => jaDiz.includes(a.codigo))) {
      avisos.push(aviso('desenho-ajustado', `No desenho, a área da obra ficou do tamanho do que já existe. A conta usa a medida que você deu (${metros(pedida.largura)} × ${metros(pedida.comprimento)}).`));
    }
  }

  return {
    ...base,
    terreno,
    imovel: imovel ? { ...imovel, lugar: lugarDoImovel, noOrcamento: false } : null,
    area,
    plano: null,
    orcamento,
    livre,
    sobra,
    avisos,
    notas,
  };
}

/** A área que o item ocupa no chão, com o piso em volta (a margem do encaixe). */
function areaComMargem(item) {
  const m = typeof item.margem === 'number' && item.margem > 0 ? item.margem : 0;
  if (m && typeof item.largura === 'number' && typeof item.comprimento === 'number') return (item.largura + 2 * m) * (item.comprimento + 2 * m);
  return item.area;
}

/** Casa e sobrado com a casa que já existe: a casa é o imóvel; só a área de lazer do resto do terreno entra na conta. */
function separarLazer(base, e, modelo, lazer) {
  const terreno = terrenoDaEntrada(e, modelo, lazer);
  const casa = casaDaEntrada(e, modelo);
  const comDados = ehObjeto(lazer) && Array.isArray(lazer.itens) && ehObjeto(lazer.padroes);
  const plano = base.separa && comDados ? planoDoLazer(e, modelo, lazer) : null;
  const itensDoPlano = plano && plano.ok ? plano.itens : [];
  const orcamento = {
    entra: 'itens',
    area: null,
    perimetro: null,
    parametros: null,
    itens: itensDoPlano.map((i) => ({ chave: i.chave, nome: i.nome, area: typeof i.area === 'number' ? i.area : null, comprimento: i.forma === 'perimetro' ? i.comprimento : null })),
  };
  if (!base.separa) {
    return { ...base, terreno: null, imovel: null, area: null, plano: null, orcamento, livre: null, sobra: null, avisos: [], notas: [] };
  }
  const avisos = [];
  // "Só uma área": sem a medida da casa que já existe, a área de lazer é o terreno dado (planoDoLazer, semCasa).
  const semCasa = Boolean(plano && plano.ok && plano.semCasa);
  const imovel = casa ? {
    area: e.soArea ? arred(casa.projecao * casa.andares) : arred(casa.largura * casa.comprimento * casa.andares),
    projecao: casa.projecao,
    andares: casa.andares,
    largura: casa.largura,
    comprimento: casa.comprimento,
    suposto: casa.suposta,
    lugar: plano && plano.ok && !semCasa ? { x: plano.casa.lugar.x, y: plano.casa.lugar.y, w: plano.casa.lugar.largura, c: plano.casa.lugar.comprimento } : null,
    noOrcamento: false,
  } : null;
  if (!comDados) avisos.push(aviso('sem-dados', 'Não deu para ler os itens da área de lazer agora.'));
  else if (!terreno) avisos.push(aviso('falta-medida', e.soUmaArea === true ? 'Diga a medida da área de lazer.' : 'Para separar, diga a medida do terreno e da casa que já existe.'));
  else if (!casa && !semCasa) avisos.push(aviso('falta-medida', 'Para separar, diga a medida do terreno e da casa que já existe.'));
  else if (plano && !plano.ok && plano.motivo === 'sem-espaco') avisos.push(aviso('sem-espaco-livre', 'A casa que já existe ocupa o terreno todo: não sobra espaço livre.'));
  // "Só uma área": a medida é a da área de lazer; a casa que já existe não tira espaço dela (planoDoLazer, semCasa).
  const livre = terreno && (casa || semCasa) ? arred(Math.max(0, terreno.area - (casa && !semCasa ? casa.projecao : 0))) : null;
  // O que a área de lazer ocupa dentro do terreno (a calçada da frente fica na rua e o muro, na divisa), com o piso em
  // volta de cada item (a margem: o deck da piscina), como no encaixe (achado da conferência da etapa B: sem a margem,
  // "Fica livre" dizia mais espaço do que o encaixe via).
  const ocupado = itensDoPlano.filter((i) => i.forma !== 'frente' && i.forma !== 'perimetro' && typeof i.area === 'number')
    .reduce((s, i) => s + areaComMargem(i), 0);
  return {
    ...base,
    terreno,
    imovel,
    area: null,
    plano,
    orcamento,
    livre,
    sobra: livre === null ? null : arred(Math.max(0, livre - ocupado)),
    avisos,
    notas: [],
  };
}

// ───────────────────────── o orçamento só da área ─────────────────────────

/**
 * O orçamento só da área da obra (de graça: nada é gravado, nenhum Tijolo sai). Com o imóvel que já existe, a casa
 * nunca entra: na casa e no sobrado vale só a área de lazer (custoDoLazer); nos outros tipos, a mesma conta da
 * calculadora (calcularFaixa), que já não lê nada do que já existe. Sem separar (a casa ainda vai ser construída), é a
 * conta de sempre.
 * @param {object} entrada
 * @param {{modelo: object, modelos?: object[], lazer?: object|null, composicoes: object, contexto: object,
 *   referencias?: object|null, hoje: string, agora: string, referencia?: object|null}} bases referencia: a do estado do
 *   perfil (calcularFaixa e custoDoLazer)
 * @returns {object} o resultado de calcularFaixa ou de custoDoLazer, com {soDaArea: boolean, onde: string|null,
 *   texto: string} a mais quando dá certo
 */
export function orcamentoDaArea(entrada, bases) {
  const b = ehObjeto(bases) ? bases : {};
  const lazer = b.lazer ?? null;
  const sep = separar(entrada, b.modelo, lazer);
  const conta = entradaSemImovel(limparEntrada(ehObjeto(entrada) ? entrada : {}));
  if (sep.ok && sep.separa && sep.onde === 'lazer') {
    const plano = sep.plano;
    if (!plano || !plano.ok) {
      const texto = limparEntrada(ehObjeto(entrada) ? entrada : {}).soUmaArea === true
        ? 'Diga a medida da área de lazer (largura e comprimento).'
        : 'Para separar, diga a medida do terreno e da casa que já existe.';
      return { ok: false, motivo: 'sem-itens', texto };
    }
    // A referência do estado vai junto (achado da conferência da etapa B): a mesma conta da obra criada da área de lazer.
    const custo = custoDoLazer(plano, { modelos: b.modelos, lazer, composicoes: b.composicoes, contexto: b.contexto, hoje: b.hoje, agora: b.agora, referencia: b.referencia ?? null });
    return custo.ok ? { ...custo, soDaArea: true, onde: 'lazer', texto: TEXTO_FORA_DO_ORCAMENTO } : custo;
  }
  const r = calcularFaixa(conta, b);
  if (!r.ok) return r;
  return sep.ok && sep.separa ? { ...r, soDaArea: true, onde: sep.onde, texto: TEXTO_FORA_DO_ORCAMENTO } : { ...r, soDaArea: false, onde: sep.ok ? sep.onde : null, texto: '' };
}

// ───────────────────────── o desenho ─────────────────────────

const LETRA = 6.2; // largura média de uma letra no tamanho 11 (a mesma do desenho do terreno)

function rotular(r, texto, curto) {
  const cabe = (t) => r.w >= t.length * LETRA + 6 && r.h >= 15;
  if (cabe(texto)) return { texto, dentro: true };
  if (curto && cabe(curto)) return { texto: curto, dentro: true };
  return { texto, dentro: false };
}

/**
 * O desenho visto de cima, no mesmo jeito de desenhoDoTerreno (em escala, a frente embaixo, só números e textos; a
 * tela monta o SVG com o texto como texto): o que já existe cinza ("Já existe") e a área da obra destacada.
 * Casa e sobrado com a casa que já existe: o desenho do terreno com a área de lazer, e a casa vira "Já existe".
 * @param {object} sep separar (ok e separa)
 * @param {{largura?: number, alturaMaxima?: number}} [o]
 * @returns {null|{largura: number, altura: number, escala: number, onde: string, lote: Array<[number, number]>|null,
 *   imovel: object|null, area: object|null, divisa: object|null, itens: object[], contorno: object[],
 *   calcadaDaFrente: object|null, muro: boolean, regua: object, rua: object, suposto: boolean, texto: string,
 *   legenda: Array<{cor: string, texto: string}>}}
 *   imovel e area: {x, y, w, h, nome, rotulo: {texto, dentro}, cor ('existente' | 'obra'), metros: {largura, comprimento}}.
 */
export function desenhoDaSeparacao(sep, o = {}) {
  if (!sep || !sep.ok || !sep.separa) return null;
  const legenda = [{ cor: 'existente', texto: LEGENDA_DO_IMOVEL }, { cor: 'obra', texto: LEGENDA_DA_AREA }];
  if (sep.onde === 'lazer') {
    const d = desenhoDoTerreno(sep.plano, o);
    if (!d) return null;
    // Sem a medida da casa que já existe ("Só uma área"): o desenho é só a área de lazer.
    const imovel = d.casa ? { ...d.casa, nome: NOME_DO_IMOVEL, rotulo: rotular(d.casa, NOME_DO_IMOVEL), cor: 'existente', existe: true } : null;
    // Na área de lazer, cada item tem a sua cor (a legenda dos itens fica com a tela): só "Já existe" vai aqui.
    return { ...d, onde: 'lazer', casa: imovel, imovel, area: null, divisa: null, texto: TEXTO_DO_ESTUDO, legenda: imovel ? legenda.slice(0, 1) : [] };
  }
  const im = sep.imovel && sep.imovel.lugar ? sep.imovel.lugar : null;
  const ar = sep.area && sep.area.lugar ? sep.area.lugar : null;
  const terreno = sep.terreno;
  if (!terreno && !im) return null;
  const largura = Number(o.largura) > 0 ? Number(o.largura) : 320;
  const alturaMaxima = Number(o.alturaMaxima) > 0 ? Number(o.alturaMaxima) : 420;
  // A moldura: o terreno; sem ele, a caixa do que já existe com a obra.
  let x0m = 0;
  let y0m = 0;
  let W;
  let L;
  if (terreno) {
    W = larguraMaior(terreno);
    L = terreno.comprimento;
  } else {
    const caixas = [im, ar].filter(Boolean);
    x0m = Math.min(...caixas.map((r) => r.x));
    y0m = Math.min(...caixas.map((r) => r.y));
    W = Math.max(...caixas.map((r) => r.x + r.w)) - x0m;
    L = Math.max(...caixas.map((r) => r.y + r.c)) - y0m;
  }
  const margemX = 12;
  const topo = 12;
  const embaixo = 34; // a rua e a régua
  const escala = arred(Math.min((largura - 2 * margemX) / W, (alturaMaxima - topo - embaixo) / L), 3);
  const px0 = (largura - W * escala) / 2;
  const px = (x) => arred(px0 + (x - x0m) * escala, 1);
  const py = (y) => arred(topo + (L - (y - y0m)) * escala, 1);
  const ret = (r) => ({ x: px(r.x), y: py(r.y + r.c), w: arred(r.w * escala, 1), h: arred(r.c * escala, 1) });
  const lote = terreno ? cantosDoLote(terreno).slice(0, 4).map(([x, y]) => [px(x), py(y)]) : null;
  const imovel = im ? (() => {
    const r = ret(im);
    return { ...r, nome: NOME_DO_IMOVEL, rotulo: rotular(r, NOME_DO_IMOVEL), cor: 'existente', existe: true, metros: { largura: im.w, comprimento: im.c } };
  })() : null;
  const area = ar ? (() => {
    const r = ret(ar);
    const ajuste = sep.area.ajustada && sep.area.pedida && sep.area.pedida.largura !== undefined ? { ajustada: true, pedida: { ...sep.area.pedida } } : {};
    return { ...r, nome: sep.nomeDoTipo, rotulo: rotular(r, sep.nomeDoTipo, 'Obra'), cor: 'obra', metros: { largura: ar.w, comprimento: ar.c }, ...ajuste };
  })() : null;
  const divisa = sep.area && sep.area.trecho ? {
    pontos: sep.area.trecho.pontos.map(([x, y]) => [px(x), py(y)]), metros: sep.area.trecho.metros, nome: sep.nomeDoTipo, cor: 'obra',
    ...(sep.area.ajustada && sep.area.pedida && sep.area.pedida.perimetro !== undefined ? { ajustada: true, pedida: { perimetro: sep.area.pedida.perimetro } } : {}),
  } : null;
  const metrosDaRegua = [1, 2, 5, 10, 20, 50].find((m) => m * escala >= 40) || 50;
  const baseY = py(y0m);
  return {
    largura,
    altura: arred(baseY + embaixo, 1),
    escala,
    onde: sep.onde,
    lote,
    casa: imovel,
    imovel,
    area,
    divisa,
    itens: [],
    contorno: [],
    calcadaDaFrente: null,
    muro: Boolean(divisa && sep.area.trecho.metros >= sep.area.trecho.volta - 0.01),
    regua: { x: arred(largura - margemX - metrosDaRegua * escala, 1), y: arred(baseY + 24, 1), w: arred(metrosDaRegua * escala, 1), metros: metrosDaRegua },
    rua: { x: arred(margemX, 1), y: arred(baseY + 16, 1), texto: terreno ? 'Frente (rua)' : 'Frente' },
    suposto: Boolean((terreno && terreno.suposto) || (sep.imovel && sep.imovel.suposto) || (sep.area && sep.area.suposta)),
    texto: TEXTO_DO_ESTUDO,
    legenda,
  };
}

// ───────────────────────── o resumo e o que vai para a obra ─────────────────────────

/**
 * As linhas curtas do resultado (texto de tela, sem HTML): o que já existe, a área da obra, o que sobra livre.
 * @returns {string[]}
 */
export function linhasDaSeparacao(sep) {
  if (!sep || !sep.ok || !sep.separa) return [];
  const linhas = [];
  if (sep.imovel) {
    const andares = sep.imovel.andares > 1 ? `, ${sep.imovel.andares} andares` : '';
    linhas.push(`Já existe: ${m2(sep.imovel.area)} construídos${andares}. Fica fora do orçamento.`);
  }
  // Sem o que já existe informado, nada de "Já existe": o resultado já diz que o que existe fica fora (TEXTO_FORA_DO_ORCAMENTO).
  if (sep.onde === 'lazer') {
    if (sep.orcamento.itens.length) linhas.push(`Entra no orçamento: ${sep.orcamento.itens.map((i) => i.nome.toLocaleLowerCase('pt-BR')).join(', ')}.`);
  } else if (sep.orcamento.entra === 'perimetro') {
    if (sep.orcamento.perimetro !== null) {
      const dada = sep.orcamento.ajustada && sep.orcamento.pedida && sep.orcamento.pedida.perimetro !== undefined ? ` (o limite do app; você deu ${metros(sep.orcamento.pedida.perimetro)})` : '';
      linhas.push(`Entra no orçamento: ${sep.nomeDoTipo.toLocaleLowerCase('pt-BR')}, ${metros(sep.orcamento.perimetro)}${dada}.`);
    }
  } else if (sep.orcamento.area !== null) {
    const dada = sep.orcamento.ajustada && sep.orcamento.pedida && sep.orcamento.pedida.area !== undefined ? ` (o limite do app; você deu ${m2(sep.orcamento.pedida.area)})` : '';
    linhas.push(`Entra no orçamento: ${sep.nomeDoTipo.toLocaleLowerCase('pt-BR')}, ${m2(sep.orcamento.area)}${dada}.`);
  }
  // "Só uma área" (a medida dada é a da área de lazer): o que fica livre é da área, não do terreno.
  if (sep.sobra !== null && sep.terreno) linhas.push(sep.onde === 'lazer' && sep.plano && sep.plano.semCasa ? `Fica livre na área de lazer: ${m2(sep.sobra)}.` : `Fica livre no terreno: ${m2(sep.sobra)}.`);
  return linhas;
}

/**
 * O que já existe para guardar na obra (obras.parametros.imovel) e no rascunho da conferência. null sem separar.
 * Campo vazio não vai.
 * @returns {null|{existe: true, onde: string, area?: number, projecao?: number, andares?: number, largura?: number,
 *   comprimento?: number, daFrente?: number, doLado?: number, suposto?: true}}
 */
export function imovelParaAObra(sep, entrada = null) {
  if (!sep || !sep.ok || !sep.separa) return null;
  const saida = { existe: true, onde: sep.onde };
  const im = sep.imovel;
  if (im) {
    for (const campo of ['area', 'projecao', 'andares', 'largura', 'comprimento']) if (typeof im[campo] === 'number') saida[campo] = im[campo];
    if (im.suposto) saida.suposto = true;
  }
  if (sep.onde !== 'lazer' && im && im.lugar && ehObjeto(entrada) && ehObjeto(entrada.valores)) {
    const { lidos } = lerCampos(entrada.valores);
    if (lidos.imovelDaFrente !== undefined) saida.daFrente = lidos.imovelDaFrente;
    if (lidos.imovelDoLado !== undefined) saida.doLado = lidos.imovelDoLado;
  }
  return imovelGuardavel(saida);
}

/**
 * Confere o que já existe antes de guardar (rascunho, obras.parametros.imovel, backup que volta): só os campos
 * conhecidos, números finitos e na faixa; o resto sai. null quando não serve.
 */
export function imovelGuardavel(bruto) {
  if (!ehObjeto(bruto) || bruto.existe !== true || !ONDE.includes(bruto.onde)) return null;
  const saida = { existe: true, onde: bruto.onde };
  const faixas = { area: [0, 5000], projecao: [0, 5000], andares: [1, 4], largura: [0, 100], comprimento: [0, 100], daFrente: [0, 2000], doLado: [0, 2000] };
  for (const [campo, [minimo, maximo]] of Object.entries(faixas)) {
    const v = bruto[campo];
    if (typeof v === 'number' && Number.isFinite(v) && v >= minimo && v <= maximo) saida[campo] = campo === 'andares' ? Math.round(v) : arred(v);
  }
  if (bruto.suposto === true) saida.suposto = true;
  return saida;
}
