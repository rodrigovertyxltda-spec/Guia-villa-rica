// Plantas da obra (Marco 5, decisão do dono, 06/12/2026): a planta baixa desenhada pelas REGRAS do app, a partir das
// medidas (terreno e construção) e dos cômodos que a obra guarda, com 3 opções de distribuição para a pessoa escolher.
//
// É ESTUDO, NÃO PROJETO: o aviso AVISO_DA_PLANTA vai sempre junto da planta e dos arquivos. As medidas de referência
// (paredes, portas, janelas, larguras, zonas, vizinhanças) ficam em dados/plantas.json — cópia exata em REFERENCIAS,
// conferida por teste — e são REFERÊNCIA, a revisar por arquiteto: nunca regra, e o texto nunca diz que a planta
// cumpre ou atende a alguma coisa.
//
// Regra pura: sem tela, sem banco, sem relógio e sem sorteio. A mesma entrada dá sempre o mesmo desenho (a IA, quando
// existe, só entende o pedido; quem desenha é esta regra).
//
// Unidades: na regra, CENTÍMETROS INTEIROS; a área dos cômodos em m² com uma casa decimal.
// Coordenadas: x da esquerda para a direita; y do FUNDO (0) para a FRENTE (o comprimento). A frente é a rua, embaixo
// do desenho. Todo retângulo é {x1, y1, x2, y2} com x1 < x2 e y1 < y2.
//
// Como desenha (pensando como arquiteto, para o resultado fazer sentido para um mestre de obras):
// 1. o retângulo da construção (largura × comprimento que a obra guarda; só com a área, a proporção que cabe no terreno
//    ou perto de 1 : 1,3) com a parede externa em volta;
// 2. zonas: social na frente, íntima no fundo, serviço junto da cozinha (opção A); a opção B troca o eixo (social de um
//    lado, íntima do outro); a opção C junta sala e cozinha num espaço só, com bancada;
// 3. cada zona vira uma fileira de cômodos (árvore de cortes) com a área de cada um perto da que a obra guarda, os
//    pequenos (banheiros, lavabo, closet, despensa, área de serviço) em colunas ao lado de quem eles servem;
// 4. corredor de 90 cm quando 3 ou mais cômodos íntimos precisam dele (senão, os quartos abrem para a sala);
// 5. portas pelo grafo: a entrada principal na sala (ou na varanda) pela frente; cada cômodo alcançável a partir da
//    entrada; banheiro e lavabo NUNCA abrem para a cozinha; o banheiro da suíte abre só para a suíte; porta a pelo
//    menos 10 cm do canto e sem bater em outra porta;
// 6. janela só em parede externa, uma por cômodo que tem janela de referência, no meio da parede externa mais longa;
// 7. várias arrumações são testadas e a melhor (pela nota: proporção, largura, área, janelas, vizinhanças) é a opção.

import { normalizar } from './modelo.js';
import { areasDosComodos } from './estimador.js';

/** O aviso do dono: vai sempre junto da planta e dos arquivos (curto, visível). */
export const AVISO_DA_PLANTA = 'Estudo feito pelo app a partir das medidas. Não é projeto: para construir, contrate arquiteto ou engenheiro.';

/** Tipos de obra que têm planta de cômodos. */
export const TIPOS_DE_OBRA_COM_PLANTA = Object.freeze(['casa-terrea', 'sobrado', 'ampliacao', 'garagem', 'area-gourmet', 'galpao', 'chale']);

const MOTIVOS_SEM_PLANTA = Object.freeze({
  muro: 'Muro não tem cômodos para desenhar.',
  cerca: 'Cerca não tem cômodos para desenhar.',
  calcada: 'Calçada não tem cômodos para desenhar.',
  piscina: 'Piscina não tem cômodos para desenhar.',
  fossa: 'Fossa não tem cômodos para desenhar.',
  laje: 'A laje fica em cima da construção: não tem cômodos para desenhar.',
  cobertura: 'O telhado fica em cima da construção: não tem cômodos para desenhar.',
  curral: 'Curral não tem cômodos para desenhar.',
  'reforma-banheiro': 'A reforma mexe num cômodo que já existe: não tem planta nova.',
  'reforma-cozinha': 'A reforma mexe num cômodo que já existe: não tem planta nova.',
  predio: 'O app não gera planta de prédio: os andares pedem projeto de arquiteto ou engenheiro.',
  'apartamento-reforma': 'A reforma mexe num apartamento que já existe: não tem planta nova.',
  'apartamento-acabamento': 'O acabamento vai num apartamento que já tem planta: o app não desenha outra.',
  'serralheria-portao': 'Portão não tem cômodos para desenhar.',
  'serralheria-grade': 'Grade não tem cômodos para desenhar.',
  'serralheria-guarda-corpo': 'Guarda-corpo e corrimão não têm cômodos para desenhar.',
  'serralheria-cobertura': 'Cobertura metálica não tem cômodos para desenhar.',
  'serralheria-mezanino': 'Mezanino metálico pede projeto de profissional: o app não desenha.',
  'serralheria-escada': 'Escada metálica não tem cômodos para desenhar.',
  'serralheria-alambrado': 'Alambrado não tem cômodos para desenhar.',
  'esquadria-janela': 'Janela não tem cômodos para desenhar.',
  'esquadria-porta': 'Porta não tem cômodos para desenhar.',
  'vidro-box': 'Box de banheiro não tem cômodos para desenhar.',
  'vidro-espelho': 'Espelho não tem cômodos para desenhar.',
  'vidro-sacada': 'Envidraçamento de sacada não tem cômodos para desenhar.',
  'vidro-sob-medida': 'Peça de vidro não tem cômodos para desenhar.',
  livre: 'Obra montada à mão: o app não sabe os cômodos para desenhar.',
});

function congelar(valor) {
  if (valor && typeof valor === 'object' && !Object.isFrozen(valor)) {
    for (const filho of Object.values(valor)) congelar(filho);
    Object.freeze(valor);
  }
  return valor;
}

/**
 * Referências da planta: cópia exata de dados/plantas.json (um teste confere). Tudo é referência, a revisar por
 * arquiteto. A tela pode passar o JSON lido como terceiro parâmetro de gerarPlantas.
 */
export const REFERENCIAS = congelar({
  referencia: true,
  aviso: 'referência, a revisar por arquiteto',
  observacao: 'Medidas de referência para o app desenhar o estudo da planta: o comum, para o desenho ter cara de casa. Não são regra e não dizem que a planta está certa; quem faz o projeto é o arquiteto ou o engenheiro. Tudo em centímetros.',
  unidade: 'cm',
  paredes: { externa: 15, interna: 10 },
  peDireito: 280,
  distanciaDoCanto: 10,
  proporcaoDaConstrucao: { padrao: 1.3, galpao: 2.5 },
  proporcaoMaxima: 2.5,
  semProporcaoMaxima: ['circulacao', 'varanda', 'escada', 'vao', 'deposito'],
  circulacao: { largura: 90, quandoIntimos: 3, hall: 110 },
  escada: { forma: 'U', largura: 190, comprimento: 300, lance: 90, patamar: 100, degraus: 16 },
  garagem: { larguraPorVaga: 270, comprimento: 500 },
  bancada: { profundidade: 60, passagem: 90, comprimentoMaximo: 240 },
  portas: {
    entrada: { largura: 90, altura: 210 },
    quarto: { largura: 80, altura: 210 },
    sala: { largura: 80, altura: 210 },
    banheiro: { largura: 70, altura: 210 },
    lavabo: { largura: 70, altura: 210 },
    garagem: { largura: 250, altura: 220, porVaga: true, observacao: '250 × 220 ou mais' },
    galpao: { largura: 400, altura: 450 },
    vao: { largura: 90, altura: 210 },
  },
  tipos: {
    sala: { nome: 'Sala', zona: 'social', largura: 300, areaMinima: 8, porta: 'sala', janela: { largura: 200, altura: 120, peitoril: 100 }, permanencia: true, revestimento: null },
    cozinha: { nome: 'Cozinha', zona: 'servico', largura: 180, areaMinima: 5, porta: 'sala', janela: { largura: 120, altura: 100, peitoril: 110 }, permanencia: true, revestimento: 150 },
    quarto: { nome: 'Quarto', zona: 'intima', largura: 240, areaMinima: 6, porta: 'quarto', janela: { largura: 150, altura: 120, peitoril: 100 }, permanencia: true, revestimento: null },
    suite: { nome: 'Suíte', zona: 'intima', largura: 270, areaMinima: 9, porta: 'quarto', janela: { largura: 150, altura: 120, peitoril: 100 }, permanencia: true, revestimento: null },
    banheiro: { nome: 'Banheiro', zona: 'intima', largura: 120, areaMinima: 2, porta: 'banheiro', janela: { largura: 60, altura: 60, peitoril: 160, alta: true }, permanencia: false, revestimento: 210 },
    'banheiro-suite': { nome: 'Banheiro da suíte', zona: 'intima', largura: 120, areaMinima: 2, porta: 'banheiro', janela: { largura: 60, altura: 60, peitoril: 160, alta: true }, permanencia: false, revestimento: 210 },
    lavabo: { nome: 'Lavabo', zona: 'social', largura: 100, areaMinima: 1.5, porta: 'lavabo', janela: { largura: 60, altura: 60, peitoril: 160, alta: true }, permanencia: false, revestimento: 120 },
    closet: { nome: 'Closet', zona: 'intima', largura: 120, areaMinima: 2, porta: 'banheiro', janela: null, permanencia: false, revestimento: null },
    escritorio: { nome: 'Escritório', zona: 'social', largura: 220, areaMinima: 5, porta: 'quarto', janela: { largura: 150, altura: 120, peitoril: 100 }, permanencia: true, revestimento: null },
    servico: { nome: 'Área de serviço', zona: 'servico', largura: 150, areaMinima: 2, porta: 'sala', janela: { largura: 100, altura: 100, peitoril: 110 }, permanencia: false, revestimento: 150 },
    despensa: { nome: 'Despensa', zona: 'servico', largura: 100, areaMinima: 1.5, porta: 'banheiro', janela: null, permanencia: false, revestimento: null },
    circulacao: { nome: 'Corredor', zona: 'circulacao', largura: 90, areaMinima: 0, porta: null, janela: null, permanencia: false, revestimento: null },
    varanda: { nome: 'Varanda', zona: 'externa', largura: 150, areaMinima: 4, porta: null, janela: null, permanencia: false, revestimento: null },
    gourmet: { nome: 'Área gourmet', zona: 'social', largura: 300, areaMinima: 8, porta: 'sala', janela: { largura: 200, altura: 120, peitoril: 110 }, permanencia: false, revestimento: null },
    garagem: { nome: 'Garagem', zona: 'externa', largura: 270, areaMinima: 10, porta: 'garagem', janela: null, permanencia: false, revestimento: null },
    ambiente: { nome: 'Cômodo', zona: 'social', largura: 240, areaMinima: 6, porta: 'quarto', janela: { largura: 150, altura: 120, peitoril: 100 }, permanencia: true, revestimento: null },
    comodo: { nome: 'Cômodo da edícula', zona: 'social', largura: 240, areaMinima: 5, porta: 'quarto', janela: { largura: 150, altura: 120, peitoril: 100 }, permanencia: true, revestimento: null },
    escada: { nome: 'Escada', zona: 'circulacao', largura: 90, areaMinima: 0, porta: null, janela: null, permanencia: false, revestimento: null },
    vao: { nome: 'Vão livre', zona: 'servico', largura: 400, areaMinima: 16, porta: null, janela: null, permanencia: false, revestimento: null },
    deposito: { nome: 'Depósito', zona: 'servico', largura: 100, areaMinima: 1, porta: 'banheiro', janela: null, permanencia: false, revestimento: null },
  },
  zonas: {
    social: ['sala', 'varanda', 'lavabo', 'escritorio', 'gourmet'],
    intima: ['quarto', 'suite', 'banheiro', 'banheiro-suite', 'closet'],
    servico: ['cozinha', 'servico', 'despensa'],
    externa: ['garagem', 'varanda'],
  },
  vizinhancas: [
    { a: 'cozinha', b: 'servico', texto: 'cozinha junto da área de serviço' },
    { a: 'cozinha', b: 'sala', texto: 'cozinha junto da sala' },
    { a: 'suite', b: 'banheiro-suite', texto: 'suíte com o banheiro dela' },
    { a: 'suite', b: 'closet', texto: 'suíte com o closet' },
    { a: 'lavabo', b: 'sala', texto: 'lavabo perto da sala' },
    { a: 'banheiro', b: 'circulacao', texto: 'banheiro social na circulação dos quartos' },
  ],
  acessos: {
    observacao: 'Para cada cômodo, os cômodos para onde a porta dele pode abrir, do mais comum para o menos comum. Banheiro e lavabo nunca abrem para a cozinha, e o banheiro da suíte abre só para a suíte.',
    sala: ['varanda', 'circulacao', 'garagem', 'gourmet', 'escada'],
    quarto: ['circulacao', 'sala', 'escritorio', 'ambiente'],
    suite: ['circulacao', 'sala'],
    banheiro: ['circulacao', 'sala', 'comodo', 'ambiente', 'garagem', 'escritorio', 'vao', 'quarto'],
    'banheiro-suite': ['suite'],
    lavabo: ['sala', 'circulacao', 'varanda', 'gourmet', 'garagem', 'vao'],
    closet: ['suite', 'quarto'],
    cozinha: ['sala', 'circulacao', 'garagem', 'varanda', 'gourmet', 'servico'],
    servico: ['cozinha', 'garagem', 'circulacao', 'gourmet', 'varanda'],
    despensa: ['cozinha', 'circulacao', 'servico'],
    escritorio: ['sala', 'circulacao', 'varanda', 'vao'],
    gourmet: ['sala', 'cozinha', 'varanda', 'circulacao', 'garagem', 'servico'],
    garagem: ['cozinha', 'servico', 'circulacao', 'sala', 'varanda', 'gourmet'],
    varanda: ['sala', 'circulacao', 'gourmet'],
    circulacao: ['sala', 'circulacao', 'escada', 'varanda', 'cozinha', 'garagem', 'gourmet', 'comodo', 'ambiente', 'vao'],
    escada: ['circulacao', 'sala'],
    ambiente: ['sala', 'circulacao', 'ambiente', 'garagem', 'varanda', 'vao'],
    comodo: ['garagem', 'sala', 'circulacao', 'varanda'],
    vao: [],
    deposito: ['vao', 'garagem', 'gourmet', 'comodo', 'ambiente', 'circulacao', 'cozinha', 'servico', 'escritorio', 'quarto'],
  },
  coresDoPiso: {
    social: '#C9B391',
    intima: '#B59C80',
    servico: '#D3D6D0',
    externa: '#A8AAA4',
    circulacao: '#CCC4B4',
  },
});

// Proibições que não dependem da tabela (regra do app, conferida por teste).
const NUNCA_ABRE_PARA = Object.freeze({
  banheiro: new Set(['cozinha', 'servico', 'despensa', 'gourmet']),
  'banheiro-suite': new Set(['cozinha', 'servico', 'despensa', 'gourmet']),
  lavabo: new Set(['cozinha', 'servico', 'despensa']),
});

const PEQUENOS = new Set(['banheiro', 'banheiro-suite', 'lavabo', 'closet', 'servico', 'despensa']);
const INTIMOS_PRINCIPAIS = new Set(['quarto', 'suite']);
const TERREO_DO_SOBRADO = new Set(['sala', 'cozinha', 'servico', 'lavabo', 'garagem', 'escritorio', 'despensa', 'gourmet', 'varanda', 'ambiente', 'comodo']);
const ORDEM_NA_COLUNA = Object.freeze({ circulacao: 0, banheiro: 1, lavabo: 2, closet: 3, despensa: 4, 'banheiro-suite': 5, servico: 6 });
const LIMITE_DE_COMODOS = 40;
const LADOS_DO_ANEL = Object.freeze(['frente', 'fundo', 'esquerda', 'direita']);

// ───────────────────────── números e textos ─────────────────────────

function agrupar(inteiro) {
  return String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Centímetros para a cota da tela: metros com duas casas e vírgula ("3,45"). */
export function metros(cm) {
  const n = Math.round(Number(cm) || 0);
  const a = Math.abs(n);
  return `${n < 0 ? '-' : ''}${agrupar(Math.floor(a / 100))},${String(a % 100).padStart(2, '0')}`;
}

/** cm² para m² com uma casa decimal (número). */
export function areaM2(cm2) {
  return Math.round((Number(cm2) || 0) / 1000) / 10;
}

/** m² para a tela: uma casa e vírgula ("12,4 m²"). */
export function textoDaArea(m2) {
  const d = Math.round((Number(m2) || 0) * 10);
  const a = Math.abs(d);
  return `${d < 0 ? '-' : ''}${agrupar(Math.floor(a / 10))},${a % 10} m²`;
}

function limitar(valor, minimo, maximo) {
  return Math.min(maximo, Math.max(minimo, valor));
}

function positivo(valor) {
  const n = typeof valor === 'string' ? Number(valor.trim().replace(',', '.')) : Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function limparNome(texto) {
  return String(texto ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

// "o quarto 2", "a sala", "a área de serviço"
function comArtigo(nome) {
  const primeira = normalizar(String(nome).split(' ')[0]);
  const artigo = /(?:a|agem|cao|dade)$|^suite$/.test(primeira) ? 'a' : 'o';
  return `${artigo} ${String(nome).toLocaleLowerCase('pt-BR')}`;
}

function maiuscula(texto) {
  return texto ? texto[0].toLocaleUpperCase('pt-BR') + texto.slice(1) : texto;
}

// ───────────────────────── tipo de obra e entrada ─────────────────────────

/**
 * A obra tem planta? Casa térrea, sobrado, chalé, ampliação, edícula/garagem, área gourmet e galpão sim; muro, cerca,
 * calçada, piscina, fossa, laje, cobertura, curral, prédio, apartamento e reformas não.
 * @param {string} tipoDeObra
 * @returns {{aplica: true} | {aplica: false, motivo: string}}
 */
export function plantaSeAplica(tipoDeObra) {
  const tipo = String(tipoDeObra ?? '');
  if (TIPOS_DE_OBRA_COM_PLANTA.includes(tipo)) return { aplica: true };
  // Serviço avulso de eletricista ou de encanador (12/12/2026): mexe no que já existe.
  if (/^(eletricista|encanador)-/.test(tipo)) return { aplica: false, motivo: 'O serviço do eletricista ou do encanador mexe no que já existe: não tem planta nova.' };
  return { aplica: false, motivo: Object.hasOwn(MOTIVOS_SEM_PLANTA, tipo) ? MOTIVOS_SEM_PLANTA[tipo] : 'Este tipo de obra não tem planta de cômodos.' };
}

function tipoPeloNome(nome) {
  const n = normalizar(nome);
  if (/banheiro da suite|banheiro suite/.test(n)) return 'banheiro-suite';
  if (/^suite/.test(n)) return 'suite';
  if (/lavabo/.test(n)) return 'lavabo';
  if (/banheiro|^wc\b/.test(n)) return 'banheiro';
  if (/quarto|dormitorio/.test(n)) return 'quarto';
  if (/gourmet|churrasq/.test(n)) return 'gourmet';
  if (/area de servico|lavanderia/.test(n)) return 'servico';
  if (/cozinha/.test(n)) return 'cozinha';
  if (/sala/.test(n)) return 'sala';
  if (/escritorio/.test(n)) return 'escritorio';
  if (/closet/.test(n)) return 'closet';
  if (/despensa/.test(n)) return 'despensa';
  if (/corredor|circulacao|hall/.test(n)) return 'circulacao';
  if (/varanda|alpendre/.test(n)) return 'varanda';
  if (/garagem/.test(n)) return 'garagem';
  if (/edicula/.test(n)) return 'comodo';
  return 'ambiente';
}

/**
 * Tipo de cômodo da planta (os mesmos ids dos locais dos modelos) a partir do local gravado: pela chave do modelo
 * ("quarto-2", "banheiro-suite-1"), e sem ela pelo nome ("Suíte", "Área de serviço"). Desconhecido: 'ambiente'.
 * @param {{chave?: string, regra?: string, nome?: string}} local
 * @returns {string}
 */
export function tipoDoComodo(local) {
  for (const chave of [local?.regra, local?.chave]) {
    const base = String(chave ?? '').replace(/(?:-b)+$/, '').replace(/-\d+$/, '');
    if (base && Object.hasOwn(REFERENCIAS.tipos, base) && base !== 'escada' && base !== 'vao') return base;
  }
  return tipoPeloNome(local?.nome);
}

/**
 * Monta a entrada de gerarPlantas a partir do que a obra guarda (Marco 4): medidas do terreno e da construção
 * (obras.parametros, nos campos do bloco `medidas` do modelo), andares, pé-direito, vagas e os cômodos com tipo, nome
 * e área. Os cômodos vêm dos locais gravados (coleção `locais`, tipo 'comodo', com `area`); sem eles, da repartição
 * do estimador (areasDosComodos).
 * @param {object} obra documento de `obras` (tipo, area, parametros)
 * @param {object} [modelo] dados/modelos/<tipo>.json
 * @param {object[]} [locais] locais da obra (os cômodos com `area`)
 * @returns {Entrada}
 */
export function entradaDaObra(obra, modelo, locais) {
  const p = obra?.parametros && typeof obra.parametros === 'object' ? obra.parametros : {};
  const tipo = String(obra?.tipo || p.tipo || modelo?.tipo || '');
  const medidas = modelo?.medidas || {};
  const cons = medidas.construcao || { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area' };
  const ter = medidas.terreno || { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' };
  const emCm = (v) => {
    const n = positivo(v);
    return n === null ? null : Math.round(n * 100);
  };
  let andares = 1;
  if (cons.andares) {
    const campo = (modelo?.campos || []).find((c) => c.campo === cons.andares);
    andares = Math.max(1, Math.round(positivo(p[cons.andares]) ?? positivo(campo?.padrao) ?? 2));
  } else if (tipo === 'sobrado') andares = Math.max(2, Math.round(positivo(p.pavimentos) ?? 2));
  const entrada = {
    tipo,
    construcao: { largura: emCm(p[cons.largura]), comprimento: emCm(p[cons.comprimento]), area: positivo(obra?.area) ?? positivo(p[cons.area]) },
    terreno: { largura: emCm(p[ter.largura]), comprimento: emCm(p[ter.comprimento]), area: positivo(p[ter.area]) },
    andares,
    peDireito: emCm(p.peDireito),
    vagas: Math.max(0, Math.round(positivo(p.vagas) ?? 0)),
    comodos: [],
  };
  if (Array.isArray(locais)) {
    entrada.comodos = locais
      .filter((l) => l && !l.removido && l.tipo === 'comodo' && positivo(l.area))
      .map((l, i) => ({ l, i }))
      .sort((a, b) => (Number(a.l.ordem) || 0) - (Number(b.l.ordem) || 0) || a.i - b.i)
      .map(({ l }) => ({ id: String(l.id ?? l.chave ?? ''), tipo: tipoDoComodo(l), nome: String(l.nome ?? ''), area: Math.round(positivo(l.area) * 10) / 10 }));
  } else if (modelo) {
    entrada.comodos = areasDosComodos(p, modelo).map((c) => ({
      id: c.chave, tipo: tipoDoComodo({ regra: c.regra, nome: c.nome }), nome: c.nome, area: c.area,
    }));
  }
  return entrada;
}

/**
 * @typedef {object} Entrada
 * @property {string} tipo tipo da obra (casa-terrea, sobrado, ampliacao, garagem, area-gourmet, galpao)
 * @property {{largura: number|null, comprimento: number|null, area: number|null}} construcao largura (frente) e
 *   comprimento (fundo) em cm; área construída em m² (somando os andares)
 * @property {{largura: number|null, comprimento: number|null, area: number|null}} [terreno] cm e m²
 * @property {number} [andares] 1 (2 ou 3 no sobrado)
 * @property {number|null} [peDireito] cm
 * @property {number} [vagas]
 * @property {Array<{id: string, tipo: string, nome: string, area: number}>} comodos área em m²
 */

function lerComodos(lista, tipoDaObra) {
  const saida = [];
  const ids = new Set();
  for (const c of Array.isArray(lista) ? lista : []) {
    if (saida.length >= LIMITE_DE_COMODOS) break;
    const area = positivo(c?.area);
    if (!area || area > 20000) continue;
    let tipo = typeof c.tipo === 'string' && Object.hasOwn(REFERENCIAS.tipos, c.tipo) ? c.tipo : 'ambiente';
    if (tipo === 'escada') continue; // a escada é do app (no mesmo lugar em todos os andares)
    if (tipo === 'vao' && tipoDaObra !== 'galpao') tipo = 'ambiente';
    let id = String(c.id ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) || `comodo-${saida.length + 1}`;
    if (id.startsWith('planta-')) id = `c-${id}`;
    while (ids.has(id)) id = `${id}-b`;
    ids.add(id);
    saida.push({ id, tipo, nome: limparNome(c.nome) || REFERENCIAS.tipos[tipo].nome, area: Math.round(area * 10) / 10 });
  }
  return saida;
}

function lerPreferencias(preferencias) {
  const p = preferencias && typeof preferencias === 'object' ? preferencias : {};
  const saida = {};
  for (const nome of ['cozinhaIntegrada', 'garagemNaFrente', 'suiteNoFundo', 'espelhar']) {
    if (typeof p[nome] === 'boolean') saida[nome] = p[nome];
  }
  if (p.entradaPelo === 'frente' || p.entradaPelo === 'lado') saida.entradaPelo = p.entradaPelo;
  return saida;
}

const arred5 = (v) => Math.max(200, Math.round(v / 5) * 5);

function prepararEntrada(entrada, ref) {
  const tipo = String(entrada?.tipo ?? '');
  const aplica = plantaSeAplica(tipo);
  if (!aplica.aplica) return { erro: aplica.motivo };
  const avisos = [];
  const andares = tipo === 'sobrado' ? limitar(Math.round(Number(entrada.andares) || 2), 2, 3) : 1;
  const comodos = lerComodos(entrada.comodos, tipo);
  const somaDosComodos = comodos.reduce((s, c) => s + c.area, 0);
  const areaTotal = positivo(entrada.construcao?.area) ?? (somaDosComodos > 0 ? Math.round((somaDosComodos / 0.88) * 10) / 10 : null);
  if (!comodos.length && tipo !== 'galpao') return { erro: 'A obra não tem cômodos com área para desenhar: confira os cômodos.' };
  if (!areaTotal) return { erro: 'Falta a área da construção para desenhar a planta.' };

  const lado = (v) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 200 && n <= 50000 ? n : null;
  };
  let W = lado(entrada.construcao?.largura);
  let L = lado(entrada.construcao?.comprimento);
  const tW = lado(entrada.terreno?.largura);
  const tL = lado(entrada.terreno?.comprimento);
  if (W && L) {
    if (tW && tL && (W > tW || L > tL)) {
      if (L <= tW && W <= tL) {
        [W, L] = [L, W];
        avisos.push('A construção foi girada para caber no terreno.');
      } else avisos.push('A construção não cabe no terreno: confira as medidas.');
    }
  } else {
    const terreo = (areaTotal * 10000) / andares;
    const proporcao = tipo === 'galpao' ? ref.proporcaoDaConstrucao.galpao : ref.proporcaoDaConstrucao.padrao;
    if (W) L = terreo / W;
    else if (L) W = terreo / L;
    else {
      W = Math.sqrt(terreo / proporcao);
      L = W * proporcao;
      if (tW && W > tW) {
        W = tW;
        L = terreo / W;
      }
    }
    W = arred5(W);
    L = arred5(L);
    if ((tW && W > tW) || (tL && L > tL)) avisos.push('A construção não cabe no terreno: confira as medidas.');
  }
  const E = ref.paredes.externa;
  if (W - 2 * E < 120 || L - 2 * E < 120) return { erro: 'A construção é pequena demais para desenhar a planta.' };
  // pouca folga até a divisa (referência: 1,50 m): sem porta nem janela desse lado. Com folga para um lado só, a
  // construção fica encostada na divisa da esquerda (o Espelhar troca o lado).
  const fechados = [];
  const FOLGA = 150;
  if (tW) {
    const folga = tW - W;
    if (folga < FOLGA) fechados.push('esquerda', 'direita');
    else if (folga < 2 * FOLGA) fechados.push('esquerda');
  }
  if (tL && tL - L < FOLGA) fechados.push('fundo');
  if (fechados.length) {
    const partes = [];
    if (fechados.includes('direita')) partes.push('nas laterais');
    else if (fechados.includes('esquerda')) partes.push('na lateral encostada na divisa');
    if (fechados.includes('fundo')) partes.push('no fundo');
    avisos.push(`Com pouca folga até a divisa, o app não pôs porta nem janela ${partes.join(' nem ')}.`);
  }
  const peDireito = Number.isFinite(entrada.peDireito) && entrada.peDireito >= 200 && entrada.peDireito <= 1500 ? Math.round(entrada.peDireito) : ref.peDireito;
  return {
    tipo, andares, comodos, W, L, peDireito, avisos, fechados,
    vagas: Math.max(0, Math.round(Number(entrada.vagas) || 0)),
    areaDaObra: areaTotal,
    areaDoTerreno: positivo(entrada.terreno?.area) ?? (tW && tL ? Math.round((tW * tL) / 1000) / 10 : null),
  };
}

// ───────────────────────── cômodos do programa ─────────────────────────

function criado(id, tipo, nome, alvo) {
  return { id, tipo, nome, alvo, area: null, zona: REFERENCIAS.tipos[tipo].zona, criado: true, anfitriao: null, ordem: 1000 };
}

function montarPrograma(base, ref) {
  const todos = base.comodos.map((c, i) => ({
    ...c, alvo: Math.max(100, Math.round(c.area * 10000)), zona: ref.tipos[c.tipo].zona, criado: false, ordem: i, anfitriao: null,
  }));
  const suites = todos.filter((c) => c.tipo === 'suite');
  const cozinha = todos.find((c) => c.tipo === 'cozinha');
  const sala = todos.find((c) => c.tipo === 'sala');
  let bs = 0;
  for (const c of todos) {
    if (c.tipo === 'banheiro-suite') {
      c.anfitriao = suites[bs]?.id ?? null;
      bs += 1;
    } else if (c.tipo === 'closet') c.anfitriao = suites[0]?.id ?? todos.find((x) => x.tipo === 'quarto')?.id ?? null;
    else if (c.tipo === 'servico' || c.tipo === 'despensa') c.anfitriao = cozinha?.id ?? null;
    else if (c.tipo === 'lavabo') c.anfitriao = sala?.id ?? null;
  }
  if (base.tipo === 'galpao' && !todos.some((c) => c.tipo === 'vao')) {
    const resto = Math.max(1, (base.W - 30) * (base.L - 30) - todos.reduce((s, c) => s + c.alvo, 0));
    todos.unshift({ ...criado('planta-vao', 'vao', ref.tipos.vao.nome, resto), ordem: -1 });
  }
  if (base.andares === 1) return [{ nome: 'Térreo', comodos: todos }];

  const terreo = todos.filter((c) => TERREO_DO_SOBRADO.has(c.tipo));
  const cima = todos.filter((c) => !TERREO_DO_SOBRADO.has(c.tipo));
  if (base.andares === 2 || cima.length < 2) return [{ nome: 'Térreo', comodos: terreo }, { nome: 'Superior', comodos: cima }];
  // três andares: os quartos (com o que é deles) repartidos entre os dois de cima, pelo peso
  const grupos = [];
  for (const c of cima) {
    if (c.anfitriao && cima.some((x) => x.id === c.anfitriao)) continue;
    grupos.push([c, ...cima.filter((x) => x.anfitriao === c.id)]);
  }
  grupos.sort((a, b) => b.reduce((s, c) => s + c.alvo, 0) - a.reduce((s, c) => s + c.alvo, 0) || a[0].ordem - b[0].ordem);
  const andarDe = [[], []];
  const pesos = [0, 0];
  for (const g of grupos) {
    const k = pesos[0] <= pesos[1] ? 0 : 1;
    andarDe[k].push(...g);
    pesos[k] += g.reduce((s, c) => s + c.alvo, 0);
  }
  const ordenar = (l) => l.sort((a, b) => a.ordem - b.ordem);
  return [
    { nome: 'Térreo', comodos: terreo },
    { nome: 'Superior 1', comodos: ordenar(andarDe[0]) },
    { nome: 'Superior 2', comodos: ordenar(andarDe[1]) },
  ].filter((p, i) => i === 0 || p.comodos.length);
}

// ───────────────────────── árvore de cortes ─────────────────────────
// folha: {folha: id, peso, fixos}; corte: {eixo: 'x'|'y', filhos: [{no, fixo}], peso}

/**
 * Menor lado de referência de um cômodo (cm), para a repartição não fazer faixa estreita (lavabo de 0,53 m, banheiro de
 * 0,35 m): quem ficaria abaixo disso ganha o mínimo e os outros dividem o resto.
 */
function ladoMinimo(comodo, cx) {
  if (comodo.tipo === 'vao') return 0;
  if (comodo.tipo === 'circulacao' || comodo.hall) return cx.ref.circulacao.largura;
  if (comodo.tipo === 'garagem') return cx.ref.garagem.larguraPorVaga;
  const t = cx.ref.tipos[comodo.tipo];
  return t ? t.largura : 0;
}

function folha(comodo, cx) {
  const fixos = {};
  if (comodo.tipo === 'garagem') {
    fixos.x = cx.ref.garagem.larguraPorVaga * Math.max(1, cx.base.vagas || 1);
    fixos.y = cx.ref.garagem.comprimento;
  }
  if (comodo.hall) {
    fixos.u = cx.ref.circulacao.largura;
    fixos.v = cx.ref.circulacao.hall;
  }
  // proporção que o lado menor não deixa passar (o lado menor cresce até o maior / proporção)
  const t = cx.ref.tipos[comodo.tipo];
  const proporcao = comodo.hall || !t || cx.semProporcao.has(comodo.tipo) || comodo.tipo === 'garagem' ? null : PEQUENOS.has(comodo.tipo) ? 3 : t.permanencia ? 2.8 : null;
  return { folha: comodo.id, peso: comodo.alvo, fixos, minimo: ladoMinimo(comodo, cx), proporcao };
}

/** Menor tamanho de um nó da árvore no eixo real ('x' ou 'y'): soma dos filhos no eixo do corte, o maior no outro. */
function minimoNoEixo(no, eixo, parede) {
  if (!no) return 0;
  if (no.folha) return no.fixos?.[eixo] ?? no.minimo ?? 0;
  if (!no.minimos) no.minimos = {};
  if (no.minimos[eixo] === undefined) {
    const deles = (no.filhos || []).map((f) => (f.fixo != null && no.eixo === eixo ? f.fixo : minimoNoEixo(f.no, eixo, parede)));
    no.minimos[eixo] = no.eixo === eixo
      ? deles.reduce((s, v) => s + v, 0) + parede * Math.max(0, deles.length - 1)
      : Math.max(0, ...deles);
  }
  return no.minimos[eixo];
}

function corte(eixo, nos, quadro) {
  const real = quadro ? quadro[eixo] : eixo;
  const inverter = quadro ? quadro[`${eixo}Inv`] : false;
  const lista = inverter ? [...nos].reverse() : nos;
  if (lista.length === 1) return lista[0];
  return {
    eixo: real,
    filhos: lista.map((no) => ({ no, fixo: no.folha ? (no.fixos[eixo] ?? no.fixos[real] ?? null) : null })),
    peso: lista.reduce((s, no) => s + no.peso, 0),
  };
}

function corteFixo(eixo, filhos) {
  return { eixo, filhos, peso: filhos.reduce((s, f) => s + (f.no?.peso ?? 0), 0) };
}

/** Reparte `total` em partes inteiras proporcionais aos pesos (maior resto; empate pela ordem). */
function repartir(total, pesos) {
  const n = pesos.length;
  if (!n) return [];
  let soma = pesos.reduce((s, p) => s + p, 0);
  const usar = soma > 0 ? pesos : pesos.map(() => 1);
  if (soma <= 0) soma = n;
  const base = usar.map((p) => Math.floor((total * p) / soma));
  const resto = total - base.reduce((s, v) => s + v, 0);
  const ordem = usar.map((p, i) => ({ i, f: total * p - base[i] * soma })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (let k = 0; k < resto; k += 1) base[ordem[k % n].i] += 1;
  return base;
}

/**
 * Tamanhos dos filhos de um corte (null quando não cabe): pelo peso (a área guardada), mas sem ninguém abaixo do
 * mínimo dele no eixo do corte (o que ficaria abaixo ganha o mínimo e os outros repartem o resto; não cabendo todos os
 * mínimos, a repartição é pelos mínimos).
 */
function tamanhosDoCorte(tamanho, filhos, parede, eixo = null, cruzado = 0) {
  const fixos = filhos.reduce((s, f) => s + (f.fixo ?? 0), 0);
  const livre = tamanho - parede * (filhos.length - 1) - fixos;
  if (livre < 0) return null;
  const variaveis = [];
  filhos.forEach((f, i) => {
    if (f.fixo == null) variaveis.push(i);
  });
  const tamanhos = filhos.map((f) => f.fixo ?? 0);
  if (!variaveis.length) {
    tamanhos[tamanhos.length - 1] += livre;
  } else {
    const pesos = variaveis.map((i) => filhos[i].no?.peso ?? filhos[i].peso ?? 0);
    const minimos = variaveis.map((i) => {
      if (!eixo) return 0;
      const no = filhos[i].no;
      const base = minimoNoEixo(no, eixo, parede);
      return no?.folha && no.proporcao && cruzado > 0 ? Math.max(base, Math.ceil(cruzado / no.proporcao)) : base;
    });
    const somaDosMinimos = minimos.reduce((s, v) => s + v, 0);
    let partes;
    if (somaDosMinimos >= livre) partes = repartir(livre, somaDosMinimos > 0 ? minimos : pesos);
    else {
      const presos = new Set();
      for (;;) {
        const soltos = variaveis.map((_, k) => k).filter((k) => !presos.has(k));
        const resto = livre - [...presos].reduce((s, k) => s + minimos[k], 0);
        const deles = repartir(resto, soltos.map((k) => pesos[k]));
        const abaixo = soltos.filter((k, j) => deles[j] < minimos[k]);
        if (!abaixo.length) {
          partes = variaveis.map((_, k) => (presos.has(k) ? minimos[k] : deles[soltos.indexOf(k)]));
          break;
        }
        for (const k of abaixo) presos.add(k);
      }
    }
    variaveis.forEach((i, k) => {
      tamanhos[i] = partes[k];
    });
  }
  return tamanhos.every((t) => t > 0) ? tamanhos : null;
}

function realizar(no, ret, parede, saida) {
  if (no.folha) {
    saida.rets.set(no.folha, ret);
    return true;
  }
  const horizontal = no.eixo === 'x';
  const tamanhos = tamanhosDoCorte(horizontal ? ret.x2 - ret.x1 : ret.y2 - ret.y1, no.filhos, parede, no.eixo, horizontal ? ret.y2 - ret.y1 : ret.x2 - ret.x1);
  if (!tamanhos) return false;
  let cursor = horizontal ? ret.x1 : ret.y1;
  for (let i = 0; i < no.filhos.length; i += 1) {
    const sub = horizontal
      ? { x1: cursor, y1: ret.y1, x2: cursor + tamanhos[i], y2: ret.y2 }
      : { x1: ret.x1, y1: cursor, x2: ret.x2, y2: cursor + tamanhos[i] };
    if (!realizar(no.filhos[i].no, sub, parede, saida)) return false;
    cursor += tamanhos[i];
    if (i < no.filhos.length - 1) {
      saida.paredes.push(horizontal
        ? { x1: cursor, y1: ret.y1, x2: cursor + parede, y2: ret.y2, espessura: parede, externa: false, orientacao: 'v' }
        : { x1: ret.x1, y1: cursor, x2: ret.x2, y2: cursor + parede, espessura: parede, externa: false, orientacao: 'h' });
      cursor += parede;
    }
  }
  return true;
}

function retangulosDoCorte(ret, eixo, filhos, parede) {
  const horizontal = eixo === 'x';
  const tamanhos = tamanhosDoCorte(horizontal ? ret.x2 - ret.x1 : ret.y2 - ret.y1, filhos, parede);
  if (!tamanhos) return null;
  let cursor = horizontal ? ret.x1 : ret.y1;
  return tamanhos.map((t) => {
    const sub = horizontal ? { x1: cursor, y1: ret.y1, x2: cursor + t, y2: ret.y2 } : { x1: ret.x1, y1: cursor, x2: ret.x2, y2: cursor + t };
    cursor += t + parede;
    return sub;
  });
}

function anel(W, L, E) {
  return [
    { x1: 0, y1: L - E, x2: W, y2: L, espessura: E, externa: true, orientacao: 'h', lado: 'frente' },
    { x1: 0, y1: 0, x2: W, y2: E, espessura: E, externa: true, orientacao: 'h', lado: 'fundo' },
    { x1: 0, y1: E, x2: E, y2: L - E, espessura: E, externa: true, orientacao: 'v', lado: 'esquerda' },
    { x1: W - E, y1: E, x2: W, y2: L - E, espessura: E, externa: true, orientacao: 'v', lado: 'direita' },
  ];
}

// ───────────────────────── nota (quanto menor, melhor) ─────────────────────────

const larg = (r) => r.x2 - r.x1;
const comp = (r) => r.y2 - r.y1;

function encostaNoAnel(r, I) {
  return r.x1 === I.x1 || r.x2 === I.x2 || r.y1 === I.y1 || r.y2 === I.y2;
}

function notaDoComodo(c, r, cx) {
  const w = larg(r);
  const h = comp(r);
  if (w <= 0 || h <= 0) return 1e9;
  const t = cx.ref.tipos[c.tipo];
  let nota = 0;
  const menor = Math.min(w, h);
  const maior = Math.max(w, h);
  if (!cx.semProporcao.has(c.tipo)) {
    const prop = maior / menor;
    if (prop > cx.ref.proporcaoMaxima) nota += 60 * (prop - cx.ref.proporcaoMaxima);
    nota += 3 * Math.max(0, prop - 1.6);
  }
  if (c.tipo === 'circulacao') {
    if (menor < cx.ref.circulacao.largura - 5) nota += 300;
    nota += (w * h) / 10000 * 1.5;
  } else if (c.tipo === 'garagem') {
    const minimo = cx.ref.garagem.larguraPorVaga * Math.max(1, cx.base.vagas || 1);
    if (w < minimo) nota += 60 * (minimo - w) / minimo;
    if (h < cx.ref.garagem.comprimento) nota += 60 * (cx.ref.garagem.comprimento - h) / cx.ref.garagem.comprimento;
  } else if (c.tipo !== 'vao' && c.tipo !== 'escada' && menor < t.largura) {
    nota += 45 * (t.largura - menor) / t.largura;
    if (menor < 0.8 * t.largura) nota += 60;
  }
  if (!c.criado && c.alvo > 0) {
    const d = Math.abs(w * h - c.alvo * cx.escala) / (c.alvo * cx.escala);
    nota += 10 * d;
    if (d > 0.15) nota += 30 * (d - 0.15);
  }
  if (t.permanencia && !encostaNoAnel(r, cx.I)) nota += 70;
  return nota;
}

function notaGeometrica(rets, comodos, cx) {
  let nota = 0;
  for (const c of comodos) {
    const r = rets.get(c.id);
    if (r) nota += notaDoComodo(c, r, cx);
  }
  return nota;
}

// ───────────────────────── fileiras (os lados da casa) ─────────────────────────

function* multiPermutacoes(itens) {
  const grupos = [];
  const porChave = new Map();
  for (const item of itens) {
    if (!porChave.has(item.chave)) {
      const g = { lista: [], usados: 0 };
      porChave.set(item.chave, g);
      grupos.push(g);
    }
    porChave.get(item.chave).lista.push(item);
  }
  const atual = [];
  function* rec() {
    if (atual.length === itens.length) {
      yield atual.slice();
      return;
    }
    for (const g of grupos) {
      if (g.usados >= g.lista.length) continue;
      atual.push(g.lista[g.usados]);
      g.usados += 1;
      yield* rec();
      g.usados -= 1;
      atual.pop();
    }
  }
  yield* rec();
}

function subconjuntosDePilhas(pilhas, exigida) {
  const saida = [];
  const n = pilhas.length;
  for (let m = 0; m < (1 << n) && saida.length < 16; m += 1) {
    const escolhidas = pilhas.filter((_, i) => m & (1 << i));
    const ids = escolhidas.flat();
    if (new Set(ids).size !== ids.length) continue;
    if (exigida && !ids.includes(exigida)) continue;
    saida.push(escolhidas);
  }
  return saida;
}

function ordemValida(ordem, lado) {
  const posicao = (id) => ordem.findIndex((c) => c.ids.includes(id));
  if (lado.primeiro) {
    const { ids, depoisDe } = lado.primeiro;
    const cabeca = ordem[0];
    const ok = cabeca.ids.some((id) => ids.includes(id))
      || (cabeca.ids.length === 1 && depoisDe[cabeca.ids[0]] && ordem[1]?.ids.includes(depoisDe[cabeca.ids[0]]));
    if (!ok) return false;
  }
  for (const id of lado.naFrente || []) {
    if (!ordem[0].ids.includes(id)) return false;
  }
  for (const id of lado.extremos || []) {
    const k = posicao(id);
    if (k > 0 && k < ordem.length - 1) return false;
  }
  for (const [a, b] of lado.juntos || []) {
    const ka = posicao(a);
    const kb = posicao(b);
    if (ka >= 0 && kb >= 0 && Math.abs(ka - kb) > 1) return false;
  }
  return true;
}

const OPCOES_DO_ANFITRIAO = Object.freeze(['b', 'a', 'depois', 'antes', 'fundo']);

function* arranjos(ordem, lado) {
  const idsDaFileira = new Map();
  ordem.forEach((cabeca, k) => cabeca.ids.forEach((id) => idsDaFileira.set(id, k)));
  const anfitrioes = [];
  const livres = [];
  for (const p of lado.pequenos) {
    if (p.anfitriao && idsDaFileira.has(p.anfitriao)) {
      let a = anfitrioes.find((x) => x.id === p.anfitriao);
      if (!a) {
        a = { id: p.anfitriao, k: idsDaFileira.get(p.anfitriao), satelites: [] };
        anfitrioes.push(a);
      }
      a.satelites.push(p);
    } else livres.push(p);
  }
  const n = ordem.length;
  // na pilha (varanda na frente da sala, garagem na frente de um cômodo), o que é do cômodo de dentro não vai para o
  // "fundo" dele: ficaria entre os dois e a varanda perderia a porta para a sala
  const dentroDePilha = new Set(ordem.filter((c) => c.pilha).map((c) => c.dentro.id));
  const opcoesDe = anfitrioes.map((a) => (dentroDePilha.has(a.id) ? OPCOES_DO_ANFITRIAO.filter((o) => o !== 'fundo') : OPCOES_DO_ANFITRIAO));
  // pequeno sem dono que a fileira prende num vão (a área de serviço junto da sala e cozinha, na ponta da ala)
  const vaoFixo = lado.vaoFixo || {};
  const radices = [...opcoesDe.map((l) => l.length), ...livres.map((p) => (Object.hasOwn(vaoFixo, p.id) ? 1 : n + 1))];
  const total = radices.reduce((s, r) => s * r, 1);
  // a ordem dos códigos salta pelo meio (passo primo com o total) para as primeiras tentativas variarem todos os
  // cômodos pequenos, não só o último
  const mdc = (a, b) => (b ? mdc(b, a % b) : a);
  let passo = Math.max(1, Math.floor(total * 0.618));
  while (total > 1 && mdc(passo, total) !== 1) passo += 1;
  for (let k = 0; k < total; k += 1) {
    const codigo = (k * passo) % total;
    let resto = codigo;
    const escolha = [];
    for (let i = radices.length - 1; i >= 0; i -= 1) {
      escolha[i] = resto % radices[i];
      resto = Math.floor(resto / radices[i]);
    }
    yield {
      anfitrioes: anfitrioes.map((a, i) => ({ ...a, onde: opcoesDe[i][escolha[i]] })),
      livres: livres.map((p, j) => ({ comodo: p, vao: Object.hasOwn(vaoFixo, p.id) ? Math.min(n, vaoFixo[p.id]) : escolha[anfitrioes.length + j] })),
    };
  }
}

function ordenarNaColuna(lista) {
  return [...lista].sort((a, b) => (a.hall ? -1 : 0) - (b.hall ? -1 : 0)
    || (ORDEM_NA_COLUNA[a.tipo] ?? 9) - (ORDEM_NA_COLUNA[b.tipo] ?? 9) || a.ordem - b.ordem);
}

function arvoreDaFileira(ordem, arranjo, lado, cx) {
  const n = ordem.length;
  const vaos = Array.from({ length: n + 1 }, () => []);
  const satelitesDe = new Map();
  for (const a of arranjo.anfitrioes) {
    if (a.onde === 'antes') vaos[a.k].push(...a.satelites);
    else if (a.onde === 'depois') vaos[a.k + 1].push(...a.satelites);
    else satelitesDe.set(a.id, a);
  }
  for (const l of arranjo.livres) vaos[l.vao].push(l.comodo);
  const q = lado.quadro;
  const coluna = (lista) => corte('v', ordenarNaColuna(lista).map((c) => folha(c, cx)), q);
  const unidade = (c) => {
    const a = satelitesDe.get(c.id);
    const principal = folha(c, cx);
    if (!a) return principal;
    if (a.onde === 'a') return corte('u', [coluna(a.satelites), principal], q);
    if (a.onde === 'b') return corte('u', [principal, coluna(a.satelites)], q);
    return corte('v', [principal, corte('u', ordenarNaColuna(a.satelites).map((s) => folha(s, cx)), q)], q);
  };
  const partes = [];
  for (let i = 0; i <= n; i += 1) {
    if (vaos[i].length) partes.push(coluna(vaos[i]));
    if (i < n) {
      const cabeca = ordem[i];
      partes.push(cabeca.pilha ? corte('v', [unidade(cabeca.dentro), unidade(cabeca.fora)], q) : unidade(cabeca.comodo));
    }
  }
  return corte('u', partes, q);
}

function fileirasCandidatas(lado, ret, cx, quantas) {
  const porId = new Map(lado.unidades.map((c) => [c.id, c]));
  const candidatas = [];
  const vistas = new Set();
  const tentar = (ordem, arranjo) => {
    const arvore = arvoreDaFileira(ordem, arranjo, lado, cx);
    const saida = { rets: new Map(), paredes: [] };
    if (!realizar(arvore, ret, cx.PI, saida)) return null;
    const chave = [...saida.rets].map(([id, r]) => `${id}:${r.x1},${r.y1},${r.x2},${r.y2}`).join(';');
    if (vistas.has(chave)) return null;
    vistas.add(chave);
    const candidata = { arvore, nota: notaGeometrica(saida.rets, lado.comodos, cx) + (lado.notaExtra ? lado.notaExtra(saida.rets) : 0), n: candidatas.length };
    candidatas.push(candidata);
    return candidata;
  };
  // 1ª volta: as ordens possíveis (com e sem pilhas), cada uma com a primeira arrumação dos cômodos pequenos
  const ordens = [];
  for (const pares of subconjuntosDePilhas(lado.pilhas || [], lado.pilhaExigida)) {
    const usados = new Set(pares.flat());
    const cabecas = [
      ...lado.unidades.filter((c) => !usados.has(c.id)).map((c) => ({ comodo: c, ids: [c.id], chave: c.tipo })),
      ...pares.map(([fora, dentro]) => ({ pilha: true, fora: porId.get(fora), dentro: porId.get(dentro), ids: [dentro, fora], chave: `p:${fora}/${dentro}` })),
    ];
    if (!cabecas.length) continue;
    let deste = 0;
    for (const ordem of multiPermutacoes(cabecas)) {
      if (!ordemValida(ordem, lado)) continue;
      deste += 1;
      if (deste > cx.ordensPorPilha) break;
      ordens.push(ordem);
    }
    if (ordens.length >= cx.limiteDeOrdens) break;
  }
  const notas = ordens.map((ordem, n) => {
    let melhor = Infinity;
    let k = 0;
    for (const arranjo of arranjos(ordem, lado)) {
      if (k >= 1) break;
      k += 1;
      const c = tentar(ordem, arranjo);
      if (c && c.nota < melhor) melhor = c.nota;
    }
    return { ordem, nota: melhor, n };
  }).filter((o) => Number.isFinite(o.nota)).sort((a, b) => a.nota - b.nota || a.n - b.n);
  // 2ª volta: as melhores ordens ganham as outras arrumações dos pequenos
  for (const { ordem } of notas.slice(0, cx.ordensBoas)) {
    let k = 0;
    for (const arranjo of arranjos(ordem, lado)) {
      k += 1;
      if (k <= 1) continue;
      if (k > cx.arranjosPorOrdem) break;
      tentar(ordem, arranjo);
    }
  }
  candidatas.sort((a, b) => a.nota - b.nota || a.n - b.n);
  return candidatas.slice(0, quantas);
}

// ───────────────────────── contatos, portas e janelas ─────────────────────────

function contatosDoPavimento(rets, paredes) {
  const porParede = paredes.map(() => ({ menor: [], maior: [] }));
  for (const [id, r] of rets) {
    paredes.forEach((p, idx) => {
      if (p.orientacao === 'h') {
        const a = Math.max(r.x1, p.x1);
        const b = Math.min(r.x2, p.x2);
        if (b <= a) return;
        if (r.y2 === p.y1) porParede[idx].menor.push({ id, a, b });
        else if (r.y1 === p.y2) porParede[idx].maior.push({ id, a, b });
      } else {
        const a = Math.max(r.y1, p.y1);
        const b = Math.min(r.y2, p.y2);
        if (b <= a) return;
        if (r.x2 === p.x1) porParede[idx].menor.push({ id, a, b });
        else if (r.x1 === p.x2) porParede[idx].maior.push({ id, a, b });
      }
    });
  }
  const vizinhos = new Map([...rets.keys()].map((id) => [id, []]));
  const externos = new Map([...rets.keys()].map((id) => [id, []]));
  porParede.forEach((lados, idx) => {
    if (paredes[idx].externa) {
      for (const t of [...lados.menor, ...lados.maior]) externos.get(t.id).push({ parede: idx, a: t.a, b: t.b });
      return;
    }
    for (const m of lados.menor) {
      for (const M of lados.maior) {
        const a = Math.max(m.a, M.a);
        const b = Math.min(m.b, M.b);
        if (b <= a) continue;
        vizinhos.get(m.id).push({ id: M.id, parede: idx, a, b });
        vizinhos.get(M.id).push({ id: m.id, parede: idx, a, b });
      }
    }
  });
  return { vizinhos, externos };
}

function giroDaPorta(parede, inicio, largura, ret) {
  if (parede.orientacao === 'h') {
    if (ret.y2 === parede.y1) return { x1: inicio, y1: parede.y1 - largura, x2: inicio + largura, y2: parede.y1 };
    if (ret.y1 === parede.y2) return { x1: inicio, y1: parede.y2, x2: inicio + largura, y2: parede.y2 + largura };
  } else {
    if (ret.x2 === parede.x1) return { x1: parede.x1 - largura, y1: inicio, x2: parede.x1, y2: inicio + largura };
    if (ret.x1 === parede.x2) return { x1: parede.x2, y1: inicio, x2: parede.x2 + largura, y2: inicio + largura };
  }
  return null;
}

const dentro = (q, r) => q.x1 >= r.x1 && q.x2 <= r.x2 && q.y1 >= r.y1 && q.y2 <= r.y2;
const cruzam = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

function retDaAbertura(parede, inicio, largura) {
  return parede.orientacao === 'h'
    ? { x1: inicio, y1: parede.y1, x2: inicio + largura, y2: parede.y2 }
    : { x1: parede.x1, y1: inicio, x2: parede.x2, y2: inicio + largura };
}

/** Procura onde abrir um vão de `largura` no trecho [a, b] da parede, sem bater em outra porta. */
function colocarAbertura(pav, { parede: idx, a, b, largura, abreEm, margem, preferir }) {
  const parede = pav.paredes[idx];
  const posicoes = [];
  const meio = Math.floor((a + b - largura) / 2);
  const inicio = a + margem;
  const fim = b - margem - largura;
  const ordem = { meio: [meio, inicio, fim], inicio: [inicio, meio, fim], fim: [fim, meio, inicio] }[preferir] ?? [inicio, fim, meio];
  for (const x of ordem) {
    if (x >= a + margem && x + largura <= b - margem && !posicoes.includes(x)) posicoes.push(x);
  }
  for (const x of posicoes) {
    const ocupado = pav.aberturas.some((o) => o.parede === idx && x < o.fim + 10 && o.inicio < x + largura + 10);
    if (ocupado) continue;
    let giro = null;
    if (abreEm) {
      giro = giroDaPorta(parede, x, largura, pav.rets.get(abreEm));
      if (!giro || !dentro(giro, pav.rets.get(abreEm))) continue;
      if (pav.giros.some((g) => g.comodo === abreEm && cruzam(g.ret, giro))) continue;
    }
    return { parede: idx, inicio: x, fim: x + largura, giro, dobradica: abreEm ? (x === fim && x !== inicio ? 'fim' : 'inicio') : null };
  }
  return null;
}

function registrarAbertura(pav, aberta, dados) {
  const parede = pav.paredes[aberta.parede];
  const ret = retDaAbertura(parede, aberta.inicio, aberta.fim - aberta.inicio);
  const porta = {
    id: `${dados.tipo === 'janela' ? 'janela' : 'porta'}-${pav.aberturas.length + 1}`,
    ...dados,
    x: ret.x1,
    y: ret.y1,
    largura: aberta.fim - aberta.inicio,
    parede: aberta.parede,
    orientacao: parede.orientacao,
    x1: ret.x1, y1: ret.y1, x2: ret.x2, y2: ret.y2,
  };
  pav.aberturas.push({ parede: aberta.parede, inicio: aberta.inicio, fim: aberta.fim });
  if (aberta.giro && dados.abreParaDentroDe) pav.giros.push({ comodo: dados.abreParaDentroDe, ret: aberta.giro });
  return porta;
}

function tiposEfetivos(c) {
  return c.integra ? ['sala', 'cozinha'] : [c.tipo];
}

/** Posição do pai na lista de acessos do filho (0 = o mais comum), ou -1 quando a porta não pode existir. */
function rankDoPai(filho, pai, cx) {
  const efetivos = tiposEfetivos(pai);
  if (filho.tipo === 'banheiro-suite' && filho.anfitriao) return pai.id === filho.anfitriao ? 0 : -1;
  const tipoDoFilho = filho.tipo === 'banheiro-suite' ? 'banheiro' : filho.tipo;
  const proibidos = NUNCA_ABRE_PARA[tipoDoFilho];
  if (proibidos && efetivos.some((t) => proibidos.has(t))) return -1;
  if (filho.anfitriao && pai.id === filho.anfitriao) return 0;
  const lista = cx.ref.acessos[tipoDoFilho] || [];
  let melhor = -1;
  for (const t of efetivos) {
    const k = lista.indexOf(t);
    if (k >= 0 && (melhor < 0 || k < melhor)) melhor = k;
  }
  if (melhor < 0) return -1;
  return filho.anfitriao ? melhor + 1 : melhor;
}

function medidaDaPorta(tipoDaPorta, cx) {
  return cx.ref.portas[tipoDaPorta] || cx.ref.portas.quarto;
}

// Cômodos que só abrem para a sala e cozinha juntas pela parte da sala (nunca ao lado da bancada nem da pia).
const PELA_PARTE_DA_SALA = new Set(['quarto', 'suite', 'escritorio', 'ambiente', 'comodo']);

/**
 * O pedaço da parede entre a sala e cozinha juntas e outro cômodo que fica na parte da sala, a uma bancada de
 * distância da parte da cozinha (null quando a parede só encosta na cozinha). As partes saem da mesma conta que o
 * desenho usa (partesDaIntegrada), com a entrada já colocada.
 */
function trechoPelaSala(pav, integrada, trecho, cx) {
  if (!pav.partes) pav.partes = new Map();
  if (!pav.partes.has(integrada.id)) pav.partes.set(integrada.id, partesDaIntegrada(integrada, pav.rets.get(integrada.id), pav, cx).partes);
  const [sala, cozinha] = pav.partes.get(integrada.id);
  const parede = pav.paredes[trecho.parede];
  const folga = cx.ref.bancada.profundidade;
  let a;
  let b;
  if (parede.orientacao === 'h') {
    if (parede.y2 !== sala.y1 && parede.y1 !== sala.y2) return null;
    [a, b] = [sala.x1, sala.x2];
    if (cozinha.x1 >= sala.x2) b -= folga;
    else if (cozinha.x2 <= sala.x1) a += folga;
  } else {
    if (parede.x2 !== sala.x1 && parede.x1 !== sala.x2) return null;
    [a, b] = [sala.y1, sala.y2];
    if (cozinha.y1 >= sala.y2) b -= folga;
    else if (cozinha.y2 <= sala.y1) a += folga;
  }
  a = Math.max(a, trecho.a);
  b = Math.min(b, trecho.b);
  return b > a ? { ...trecho, a, b } : null;
}

function portaEntre(pav, filho, pai, trechoInteiro, cx) {
  const margem = cx.ref.distanciaDoCanto;
  let trecho = trechoInteiro;
  const integrada = pai.integra ? pai : filho.integra ? filho : null;
  if (integrada && PELA_PARTE_DA_SALA.has((integrada === pai ? filho : pai).tipo)) {
    trecho = trechoPelaSala(pav, integrada, trecho, cx);
    if (!trecho) return null;
  }
  const ehVao = filho.tipo === 'circulacao' || filho.tipo === 'escada' || pai.tipo === 'escada'
    || (filho.tipo === 'varanda' && pai.tipo !== 'sala') || (pai.tipo === 'circulacao' && filho.tipo === 'varanda');
  if (ehVao) {
    const margemDoVao = cx.ref.distanciaDoCanto;
    // na escada em "U", o vão pega a largura dos dois lances (a saída de um e a chegada do outro)
    const larguraDoVao = (filho.tipo === 'escada' || pai.tipo === 'escada') && cx.ref.escada.forma === 'U' ? cx.ref.escada.largura : cx.ref.portas.vao.largura;
    const largura = Math.min(larguraDoVao, trecho.b - trecho.a - 2 * margemDoVao);
    if (largura < 60) return null;
    const aberta = colocarAbertura(pav, { parede: trecho.parede, a: trecho.a, b: trecho.b, largura, abreEm: null, margem: margemDoVao, preferir: 'meio' });
    if (!aberta) return null;
    return registrarAbertura(pav, aberta, { tipo: 'vao', altura: cx.ref.portas.vao.altura, abreParaDentroDe: null, entre: [filho.id, pai.id], principal: false });
  }
  let medida;
  let primeiro;
  if (filho.tipo === 'varanda') {
    medida = cx.ref.portas.entrada;
    primeiro = pai.id;
  } else if (filho.tipo === 'garagem' || pai.tipo === 'garagem') {
    // a porta entre a garagem e a casa abre para dentro da garagem (não bate em quem passa no corredor)
    medida = cx.ref.portas.quarto;
    primeiro = filho.tipo === 'garagem' ? filho.id : pai.id;
  } else {
    medida = medidaDaPorta(cx.ref.tipos[filho.tipo].porta || 'quarto', cx);
    primeiro = filho.id;
  }
  const segundo = primeiro === filho.id ? pai.id : filho.id;
  const tentativas = [primeiro, segundo];
  for (const abreEm of tentativas) {
    const aberta = colocarAbertura(pav, { parede: trecho.parede, a: trecho.a, b: trecho.b, largura: medida.largura, abreEm, margem });
    if (aberta) {
      return registrarAbertura(pav, aberta, {
        tipo: 'porta', altura: medida.altura, abreParaDentroDe: abreEm, entre: [filho.id, pai.id], principal: false, dobradica: aberta.dobradica,
      });
    }
  }
  return null;
}

function trechosExternos(pav, id, lado, cx) {
  if (cx?.fechados?.has(lado)) return [];
  return pav.externos.get(id).filter((t) => pav.paredes[t.parede].lado === lado);
}

function abrirParaFora(pav, comodo, { lados, largura, altura, tipo, principal, abreEm, margem, preferir, longeDe = null }) {
  for (const lado of lados) {
    for (const t of trechosExternos(pav, comodo.id, lado, pav.cx)) {
      const w = typeof largura === 'function' ? largura(t.b - t.a) : largura;
      if (!(w >= 60)) continue;
      let onde = preferir;
      if (longeDe) {
        // a porta vai para a ponta da parede mais longe do retângulo (a sala integrada: longe da parte da cozinha)
        const horizontal = pav.paredes[t.parede].orientacao === 'h';
        const centro = horizontal ? (longeDe.x1 + longeDe.x2) / 2 : (longeDe.y1 + longeDe.y2) / 2;
        onde = centro > (t.a + t.b) / 2 ? 'inicio' : 'fim';
      }
      const aberta = colocarAbertura(pav, { parede: t.parede, a: t.a, b: t.b, largura: w, abreEm, margem, preferir: onde });
      if (aberta) {
        return registrarAbertura(pav, aberta, {
          tipo, altura, abreParaDentroDe: abreEm, entre: [comodo.id, 'fora'], principal, dobradica: abreEm ? aberta.dobradica : null,
        });
      }
    }
  }
  return null;
}

/** Portas do andar: entrada, portão, aberturas da varanda e a árvore de portas a partir da entrada. */
function ligarPortas(pav, cx) {
  const porId = pav.porId;
  const conectados = new Set();
  const ranks = [];
  const lateral = cx.prefs.entradaPelo === 'lado';
  const ladosDaEntrada = lateral ? ['esquerda', 'direita', 'frente'] : ['frente', 'esquerda', 'direita'];
  const hub = pav.hub ? porId.get(pav.hub) : null;
  const E = cx.ref.portas.entrada;

  // portão da garagem e do galpão
  for (const c of pav.comodos) {
    if (c.tipo === 'garagem') {
      const vagas = Math.max(1, cx.base.vagas || 1);
      const p = abrirParaFora(pav, c, {
        lados: ['frente'], largura: (livre) => Math.min(cx.ref.portas.garagem.largura * vagas, livre - 2 * cx.ref.distanciaDoCanto),
        altura: cx.ref.portas.garagem.altura, tipo: 'portao', principal: hub?.id === c.id, abreEm: null, margem: cx.ref.distanciaDoCanto, preferir: 'meio',
      });
      if (!p) return null;
      pav.portas.push(p);
      if (p.principal) conectados.add(c.id);
    }
    if (c.tipo === 'vao') {
      const p = abrirParaFora(pav, c, {
        lados: ['frente'], largura: (livre) => Math.min(cx.ref.portas.galpao.largura, livre - 2 * cx.ref.distanciaDoCanto),
        altura: cx.ref.portas.galpao.altura, tipo: 'portao', principal: true, abreEm: null, margem: cx.ref.distanciaDoCanto, preferir: 'meio',
      });
      if (!p) return null;
      pav.portas.push(p);
      conectados.add(c.id);
    }
  }

  // entrada principal
  if (hub && !conectados.has(hub.id)) {
    let principal = null;
    if (hub.tipo === 'escada') {
      conectados.add(hub.id);
    } else if (hub.tipo === 'gourmet' || hub.tipo === 'varanda') {
      principal = abrirParaFora(pav, hub, {
        lados: ladosDaEntrada, largura: (livre) => Math.min(300, livre - 60), altura: E.altura, tipo: 'vao', principal: true, abreEm: null, margem: 30, preferir: 'meio',
      });
    } else {
      // sala com a cozinha integrada: a porta da rua fica do lado da sala, longe da área de serviço (que puxa a cozinha)
      const servicoDaIntegrada = hub.integra ? pav.comodos.find((x) => (x.tipo === 'servico' || x.tipo === 'despensa') && x.anfitriao === hub.id) : null;
      const longeDe = servicoDaIntegrada ? pav.rets.get(servicoDaIntegrada.id) : null;
      const pelaParede = (lados) => abrirParaFora(pav, hub, { lados, largura: E.largura, altura: E.altura, tipo: 'porta', principal: true, abreEm: hub.id, margem: 30, longeDe });
      // varanda encostada na sala: a entrada é pela varanda
      const pelaVaranda = () => {
        for (const varanda of pav.comodos.filter((v) => v.tipo === 'varanda' && pav.vizinhos.get(v.id).some((t) => t.id === hub.id))) {
          const entrada = abrirParaFora(pav, varanda, {
            lados: lateral ? ['esquerda', 'direita', 'frente'] : ['frente', 'esquerda', 'direita'], largura: (livre) => livre - 60, altura: E.altura, tipo: 'vao', principal: true, abreEm: null, margem: 30, preferir: 'meio',
          });
          if (!entrada) continue;
          const trecho = pav.vizinhos.get(varanda.id).find((t) => t.id === hub.id);
          const porta = portaEntre(pav, varanda, hub, trecho, cx);
          if (!porta) return null;
          pav.portas.push(porta);
          conectados.add(varanda.id);
          return entrada;
        }
        return null;
      };
      principal = pelaParede(lateral ? ['esquerda', 'direita'] : ['frente']) || pelaVaranda() || pelaParede(lateral ? ['frente'] : ['esquerda', 'direita']);
    }
    if (hub.tipo !== 'escada') {
      // sem parede livre para a porta (lote estreito, garagem na frente da sala): entra-se pelo portão da garagem
      const portaoDaGaragem = !principal && pav.portas.find((p) => p.tipo === 'portao' && pav.porId.get(p.entre[0])?.tipo === 'garagem'
        && pav.vizinhos.get(hub.id).some((t) => t.id === p.entre[0]));
      if (portaoDaGaragem) {
        portaoDaGaragem.principal = true;
        conectados.add(portaoDaGaragem.entre[0]);
      } else {
        if (!principal) return null;
        pav.portas.push(principal);
        conectados.add(hub.id);
      }
    }
  }
  if (!conectados.size) return null;

  // varanda aberta para fora (além da entrada)
  for (const v of pav.comodos.filter((c) => c.tipo === 'varanda')) {
    if (pav.portas.some((p) => p.entre.includes(v.id) && p.entre.includes('fora'))) continue;
    const p = abrirParaFora(pav, v, { lados: ['frente', 'esquerda', 'direita'], largura: (livre) => livre - 60, altura: E.altura, tipo: 'vao', principal: false, abreEm: null, margem: 30, preferir: 'meio' });
    if (p) pav.portas.push(p);
  }

  const pendentes = pav.comodos.filter((c) => !conectados.has(c.id)).map((c) => c.id);
  const bloqueados = new Set();
  while (pendentes.length) {
    let melhor = null;
    for (const id of pendentes) {
      const filho = porId.get(id);
      for (const t of pav.vizinhos.get(id)) {
        if (!conectados.has(t.id)) continue;
        const pai = porId.get(t.id);
        const rank = rankDoPai(filho, pai, cx);
        if (rank < 0 || bloqueados.has(`${id}|${t.id}|${t.parede}`)) continue;
        const k = [rank, filho.ordem, pai.ordem, t.parede];
        if (!melhor || k[0] < melhor.k[0] || (k[0] === melhor.k[0] && (k[1] < melhor.k[1] || (k[1] === melhor.k[1] && (k[2] < melhor.k[2] || (k[2] === melhor.k[2] && k[3] < melhor.k[3])))))) {
          melhor = { k, filho, pai, trecho: t };
        }
      }
    }
    if (!melhor) {
      // quem tem abertura para fora (garagem pelo portão, varanda) entra pela rua
      const porFora = pendentes.find((id) => pav.portas.some((p) => p.entre.includes(id) && p.entre.includes('fora')));
      if (porFora) {
        conectados.add(porFora);
        pendentes.splice(pendentes.indexOf(porFora), 1);
        continue;
      }
      // ampliação e edícula: o cômodo que não liga por dentro ganha porta para fora
      if (cx.base.tipo === 'ampliacao' || cx.base.tipo === 'garagem') {
        const proprio = pendentes.map((id) => porId.get(id)).find((c) => cx.ref.tipos[c.tipo].permanencia && trechosExternos(pav, c.id, 'frente', cx).length);
        if (proprio) {
          const p = abrirParaFora(pav, proprio, { lados: ['frente'], largura: E.largura, altura: E.altura, tipo: 'porta', principal: false, abreEm: proprio.id, margem: 30 });
          if (p) {
            pav.portas.push(p);
            conectados.add(proprio.id);
            pendentes.splice(pendentes.indexOf(proprio.id), 1);
            ranks.push(3);
            continue;
          }
        }
      }
      return null;
    }
    const porta = portaEntre(pav, melhor.filho, melhor.pai, melhor.trecho, cx);
    if (!porta) {
      bloqueados.add(`${melhor.filho.id}|${melhor.pai.id}|${melhor.trecho.parede}`);
      continue;
    }
    pav.portas.push(porta);
    ranks.push(melhor.k[0]);
    conectados.add(melhor.filho.id);
    pendentes.splice(pendentes.indexOf(melhor.filho.id), 1);
  }
  return ranks;
}

function colocarJanelas(pav, cx) {
  const ordemDosLados = { frente: 0, fundo: 1, esquerda: 2, direita: 3 };
  for (const c of pav.comodos) {
    const t = cx.ref.tipos[c.tipo];
    const ref = t.janela;
    if (!ref) continue;
    const trechos = [...pav.externos.get(c.id)].filter((t2) => !cx.fechados.has(pav.paredes[t2.parede].lado))
      .sort((a, b) => (b.b - b.a) - (a.b - a.a) || ordemDosLados[pav.paredes[a.parede].lado] - ordemDosLados[pav.paredes[b.parede].lado]);
    // sem parede de fora livre, o cômodo de permanência (a sala atrás da varanda) abre a janela para a varanda, que é
    // aberta para a rua
    if (t.permanencia) {
      trechos.push(...pav.vizinhos.get(c.id).filter((v) => pav.porId.get(v.id)?.tipo === 'varanda')
        .sort((a, b) => (b.b - b.a) - (a.b - a.a) || a.parede - b.parede));
    }
    let feita = null;
    for (const t2 of trechos) {
      // pedaços livres do trecho (fora das portas e dos portões)
      const ocupados = pav.aberturas.filter((o) => o.parede === t2.parede && o.fim > t2.a && o.inicio < t2.b)
        .map((o) => [o.inicio - cx.ref.distanciaDoCanto, o.fim + cx.ref.distanciaDoCanto]).sort((a, b) => a[0] - b[0]);
      const livres = [];
      let cursor = t2.a;
      for (const [i, f] of ocupados) {
        if (i > cursor) livres.push([cursor, i]);
        cursor = Math.max(cursor, f);
      }
      if (cursor < t2.b) livres.push([cursor, t2.b]);
      const meio = (t2.a + t2.b) / 2;
      livres.sort((p, q) => {
        const pm = p[0] <= meio && meio <= p[1] ? 0 : 1;
        const qm = q[0] <= meio && meio <= q[1] ? 0 : 1;
        return pm - qm || (q[1] - q[0]) - (p[1] - p[0]) || p[0] - q[0];
      });
      for (const [a, b] of livres) {
        const margem = cx.ref.distanciaDoCanto;
        const largura = Math.min(ref.largura, b - a - 2 * margem);
        if (largura < 40) continue;
        const centro = pm(a, b, meio, largura, margem);
        const aberta = { parede: t2.parede, inicio: centro, fim: centro + largura };
        feita = registrarAbertura(pav, aberta, {
          tipo: 'janela', altura: ref.altura, peitoril: ref.peitoril, alta: Boolean(ref.alta), comodo: c.id, ...(t2.id ? { varanda: t2.id } : {}),
        });
        break;
      }
      if (feita) break;
    }
    if (feita) {
      delete feita.tipo;
      pav.janelas.push(feita);
    }
  }
}

// janela centrada no meio do trecho, puxada para dentro do pedaço livre
function pm(a, b, meio, largura, margem) {
  let x = Math.round(meio - largura / 2);
  if (x < a + margem) x = a + margem;
  if (x + largura > b - margem) x = b - margem - largura;
  return x;
}

// ───────────────────────── o andar inteiro ─────────────────────────

function hubDoPavimento(comodos, superior) {
  if (superior) return comodos.find((c) => c.tipo === 'escada')?.id ?? null;
  for (const tipo of ['sala', 'gourmet', 'garagem', 'vao', 'ambiente', 'comodo', 'quarto', 'suite', 'escritorio', 'cozinha']) {
    const lista = comodos.filter((c) => c.tipo === tipo);
    if (lista.length) return [...lista].sort((a, b) => b.alvo - a.alvo || a.ordem - b.ordem)[0].id;
  }
  return comodos[0]?.id ?? null;
}

const PASSAGENS = new Set(['sala', 'circulacao', 'varanda', 'escada', 'gourmet']);
const PRECISAM_DE_PASSAGEM = new Set(['quarto', 'suite', 'escritorio', 'banheiro', 'lavabo']);

/**
 * Quarto, escritório, banheiro social e lavabo que só se alcançam passando por um cômodo que não é de passagem (a
 * cozinha, a área de serviço, a garagem ou outro quarto), a partir da entrada (no andar de cima, da escada).
 * @returns {Array<{id: string, por: string}>} o cômodo e o primeiro cômodo que não é de passagem no caminho
 */
function caminhosRuins(pav, superior) {
  const passagem = (c) => PASSAGENS.has(c.tipo) || Boolean(c.integra);
  const ligados = new Map(pav.comodos.map((c) => [c.id, []]));
  for (const p of pav.portas) {
    const [a, b] = p.entre;
    if (ligados.has(a) && ligados.has(b)) {
      ligados.get(a).push(b);
      ligados.get(b).push(a);
    }
  }
  const inicio = [...new Set(superior
    ? pav.comodos.filter((c) => c.tipo === 'escada').map((c) => c.id)
    : pav.portas.filter((p) => p.entre.includes('fora') && (p.tipo !== 'portao' || p.principal)).map((p) => p.entre.find((id) => id !== 'fora')))];
  if (!inicio.length) return [];
  // pelas passagens: quem encosta numa passagem alcançada está bem servido
  const alcancadas = new Set(inicio);
  const fila = [...inicio];
  while (fila.length) {
    const id = fila.shift();
    if (!passagem(pav.porId.get(id)) && !inicio.includes(id)) continue;
    for (const outro of ligados.get(id)) {
      if (!alcancadas.has(outro)) {
        alcancadas.add(outro);
        fila.push(outro);
      }
    }
  }
  // o caminho por qualquer porta, para dizer por onde se passa
  const anterior = new Map(inicio.map((id) => [id, null]));
  const fila2 = [...inicio];
  while (fila2.length) {
    const id = fila2.shift();
    for (const outro of ligados.get(id)) {
      if (!anterior.has(outro)) {
        anterior.set(outro, id);
        fila2.push(outro);
      }
    }
  }
  const ruins = [];
  for (const c of pav.comodos) {
    if (!PRECISAM_DE_PASSAGEM.has(c.tipo) || alcancadas.has(c.id) || !anterior.has(c.id)) continue;
    const caminho = [];
    for (let id = anterior.get(c.id); id; id = anterior.get(id)) caminho.unshift(id);
    const por = caminho.find((id) => !passagem(pav.porId.get(id)));
    if (por) ruins.push({ id: c.id, por });
  }
  return ruins;
}

function avaliarPavimento(arvore, comodos, cx, extra = {}) {
  const I = cx.I;
  const saida = { rets: new Map(), paredes: [] };
  if (!realizar(arvore, I, cx.PI, saida)) return null;
  for (const c of comodos) if (!saida.rets.has(c.id)) return null;
  const paredes = [...anel(cx.base.W, cx.base.L, cx.PE), ...saida.paredes];
  const { vizinhos, externos } = contatosDoPavimento(saida.rets, paredes);
  const pav = {
    rets: saida.rets, paredes, vizinhos, externos, comodos, porId: new Map(comodos.map((c) => [c.id, c])),
    hub: extra.hub ?? hubDoPavimento(comodos, extra.superior), portas: [], janelas: [], aberturas: [], giros: [], cx,
  };
  const ranks = ligarPortas(pav, cx);
  if (!ranks) return null;
  colocarJanelas(pav, cx);
  pav.passaPor = cx.ehCasa ? caminhosRuins(pav, extra.superior) : [];
  pav.soltas = varandasSoltas(pav);

  let nota = notaGeometrica(saida.rets, comodos, cx);
  nota += 200 * (pav.passaPor.length + pav.soltas.length);
  nota += ranks.reduce((s, r) => s + 4 * r, 0);
  const comJanela = new Set(pav.janelas.map((j) => j.comodo));
  for (const c of comodos) {
    const t = cx.ref.tipos[c.tipo];
    if (t.janela && !comJanela.has(c.id)) nota += t.permanencia ? 80 : 6;
  }
  // vizinhanças desejadas (dados/plantas.json): portas entre os tipos
  const ligados = (ta, tb, filtro = () => true) => pav.portas.some((p) => {
    const [x, y] = p.entre.map((id) => pav.porId.get(id));
    if (!x || !y || !filtro(x, y)) return false;
    const tx = tiposEfetivos(x);
    const ty = tiposEfetivos(y);
    return (tx.includes(ta) && ty.includes(tb)) || (tx.includes(tb) && ty.includes(ta));
  });
  for (const v of cx.ref.vizinhancas) {
    const temA = comodos.some((c) => tiposEfetivos(c).includes(v.a));
    const temB = comodos.some((c) => tiposEfetivos(c).includes(v.b));
    if (!temA || !temB) continue;
    if (v.a === 'cozinha' && v.b === 'sala' && comodos.some((c) => c.integra)) continue;
    const proximos = (x, y) => !(v.b === 'circulacao' && v.a === 'banheiro' && (x.anfitriao || y.anfitriao));
    if (!ligados(v.a, v.b, proximos)) nota += 10;
  }
  // preferências
  const principal = pav.portas.find((p) => p.principal);
  if (cx.prefs.entradaPelo === 'lado' && principal && pav.paredes[principal.parede].lado === 'frente') nota += 40;
  if (cx.prefs.entradaPelo !== 'lado' && principal && pav.paredes[principal.parede].lado !== 'frente') nota += 60;
  for (const s of comodos.filter((c) => c.tipo === 'suite')) {
    const r = saida.rets.get(s.id);
    if (cx.prefs.suiteNoFundo === true && r.y1 !== I.y1) nota += 30;
    if (cx.prefs.suiteNoFundo === false && r.y2 !== I.y2) nota += 30;
  }
  return { pav, nota };
}

// ───────────────────────── as famílias de opções ─────────────────────────

function separar(comodos) {
  const sala = comodos.find((c) => c.tipo === 'sala');
  const cozinha = comodos.find((c) => c.tipo === 'cozinha');
  return { sala, cozinha };
}

/** Junta sala e cozinha num cômodo só (opção C). Devolve a lista nova (a entrada não muda). */
function integrarCozinha(comodos) {
  const { sala, cozinha } = separar(comodos);
  if (!sala || !cozinha) return null;
  const junto = {
    id: 'planta-sala-cozinha', tipo: 'sala', nome: 'Sala e cozinha', alvo: sala.alvo + cozinha.alvo, area: Math.round((sala.area + cozinha.area) * 10) / 10,
    zona: 'social', criado: false, anfitriao: null, ordem: Math.min(sala.ordem, cozinha.ordem), integra: true, une: [sala.id, cozinha.id],
    alvoSala: sala.alvo, alvoCozinha: cozinha.alvo, nomeSala: sala.nome, nomeCozinha: cozinha.nome,
  };
  return comodos.filter((c) => c !== sala && c !== cozinha).map((c) => (c.anfitriao === sala.id || c.anfitriao === cozinha.id ? { ...c, anfitriao: junto.id } : c)).concat(junto)
    .sort((a, b) => a.ordem - b.ordem);
}

function quadros() {
  return {
    // A: fileira de baixo (frente): u = x; v de cima (acesso) para baixo (rua)
    frente: { u: 'x', uInv: false, v: 'y', vInv: false },
    // A: fileira de cima (fundo): v do acesso (embaixo) para cima (parede do fundo)
    fundo: { u: 'x', uInv: false, v: 'y', vInv: true },
    // B: lado esquerdo, da frente para o fundo; v do acesso (direita) para a parede da esquerda
    esquerda: { u: 'y', uInv: true, v: 'x', vInv: true },
    // B: lado direito, da frente para o fundo; v do acesso (esquerda) para a parede da direita
    direita: { u: 'y', uInv: true, v: 'x', vInv: false },
    // uma fileira só, de frente: v da rua para o fundo
    unica: { u: 'x', uInv: false, v: 'y', vInv: true },
    // uma fileira só, da frente para o fundo
    unicaFundo: { u: 'y', uInv: true, v: 'x', vInv: false },
  };
}

function ladoDe(comodos, quadro, opcoes = {}) {
  const lista = comodos.filter(Boolean);
  if (!lista.length) return null;
  const ids = new Set(lista.map((c) => c.id));
  const solto = (c) => (c.anfitriao && !ids.has(c.anfitriao) ? { ...c, anfitriao: null } : c);
  let unidades = lista.filter((c) => !PEQUENOS.has(c.tipo) && !c.hall);
  let pequenos = lista.filter((c) => PEQUENOS.has(c.tipo) || c.hall).map(solto);
  if (!unidades.length) {
    // só cômodos pequenos deste lado: cada um vira uma unidade da fileira
    unidades = lista.map((c) => ({ ...c, anfitriao: null }));
    pequenos = [];
  }
  return { quadro, unidades, pequenos, comodos: lista, peso: lista.reduce((s, c) => s + c.alvo, 0), ...opcoes };
}

/** Melhor andar para dois lados (e a espinha no meio, se houver), testando a divisão pelo peso e um pouco para cada lado. */
function melhorAndar(args) {
  const { eixo, lados, espinha, fixoDoPrimeiro, cx } = args;
  if (fixoDoPrimeiro != null || !lados[0] || !lados[1]) return melhorAndarComCorte(args);
  const total = eixo === 'x' ? larg(cx.I) : comp(cx.I);
  const livre = total - (espinha ? espinha.largura + 2 * cx.PI : cx.PI);
  const fracao = lados[0].peso / Math.max(1, lados[0].peso + lados[1].peso);
  let melhor = null;
  for (const fator of cx.fatores ?? [1, 0.86, 1.14]) {
    const fixo = Math.round(livre * limitar(fracao * fator, 0.12, 0.88));
    const r = melhorAndarComCorte({ ...args, fixoDoPrimeiro: fixo });
    if (r && (!melhor || r.nota < melhor.nota)) melhor = r;
  }
  return melhor;
}

/**
 * Faixa da escada (sobrado): a escada fica numa ponta de um dos lados, encostada na circulação, em pé (ao longo da
 * profundidade do lado). Como a divisão dos lados é a mesma em todos os andares, a escada fica no mesmo lugar.
 * A escada é em "U": sobe um lance da circulação até o patamar, junto da parede, e volta no outro lance. Assim, a
 * saída no térreo e a chegada no andar de cima ficam as duas do lado da circulação.
 * Sobrando fundo, um patamar entre a circulação e a escada.
 */
function faixaDaEscada(retLado, indice, eixo, escadaNoLado, cx) {
  const uReal = eixo === 'y' ? 'x' : 'y';
  const profundidade = eixo === 'y' ? comp(retLado) : larg(retLado);
  const { largura, comprimento } = cx.ref.escada;
  if (profundidade < comprimento) return null;
  const [a1, a2] = uReal === 'x' ? [retLado.x1, retLado.x2] : [retLado.y1, retLado.y2];
  if (a2 - a1 < largura + cx.PI + 150) return null;
  const inicio = escadaNoLado.posicao === 'inicio';
  const faixaDaFileira = inicio ? [a1 + largura + cx.PI, a2] : [a1, a2 - largura - cx.PI];
  const retFileira = uReal === 'x' ? { ...retLado, x1: faixaDaFileira[0], x2: faixaDaFileira[1] } : { ...retLado, y1: faixaDaFileira[0], y2: faixaDaFileira[1] };
  const comPatamar = profundidade - comprimento - cx.PI >= cx.ref.circulacao.largura;
  let no = folha(escadaNoLado.escada, cx);
  if (comPatamar) {
    // da circulação para a parede: patamar e escada (o lado 0 fica antes da espinha)
    const filhos = [{ no: folha(escadaNoLado.patamar, cx), fixo: null }, { no: folha(escadaNoLado.escada, cx), fixo: comprimento }];
    if (indice === 0) filhos.reverse();
    no = corteFixo(eixo, filhos);
  }
  const envolver = (arvore) => corteFixo(uReal, inicio
    ? [{ no, fixo: largura }, { no: arvore, fixo: null }]
    : [{ no: arvore, fixo: null }, { no, fixo: largura }]);
  return { retFileira, envolver, comPatamar };
}

function melhorAndarComCorte({ eixo, lados, espinha, fixoDoPrimeiro, comodos, cx, superior = false, hub = null, escadaNoLado = null }) {
  const filhosDoTopo = [];
  if (lados[0]) filhosDoTopo.push({ peso: lados[0].peso, fixo: fixoDoPrimeiro ?? null });
  if (espinha) filhosDoTopo.push({ peso: 0, fixo: espinha.largura });
  if (lados[1]) filhosDoTopo.push({ peso: lados[1].peso, fixo: null });
  if (!lados[0] && !lados[1]) return null;
  if (fixoDoPrimeiro != null && lados[0] && !lados[1] && !espinha) filhosDoTopo[0].fixo = null;
  const rets = retangulosDoCorte(cx.I, eixo, filhosDoTopo.map((f) => ({ fixo: f.fixo, peso: f.peso, no: { peso: f.peso } })), cx.PI);
  if (!rets) return null;
  let k = 0;
  const retDe = [];
  if (lados[0]) retDe[0] = rets[k++];
  const retEspinha = espinha ? rets[k++] : null;
  if (lados[1]) retDe[1] = rets[k++];
  let faixa = null;
  let usados = comodos;
  if (escadaNoLado) {
    if (!lados[escadaNoLado.indice]) return null;
    faixa = faixaDaEscada(retDe[escadaNoLado.indice], escadaNoLado.indice, eixo, escadaNoLado, cx);
    if (!faixa) return null;
    retDe[escadaNoLado.indice] = faixa.retFileira;
    usados = [...comodos, escadaNoLado.escada, ...(faixa.comPatamar ? [escadaNoLado.patamar] : [])];
  }
  const K = cx.quantasFileiras;
  const hubDoAndar = hub ?? hubDoPavimento(usados, superior);
  const listas = lados.map((lado, i) => {
    if (!lado) return [null];
    const r = retDe[i];
    const chave = [
      lado.comodos.map((c) => `${c.id}>${c.anfitriao ?? ''}`).join(','), JSON.stringify(lado.quadro), JSON.stringify(lado.pilhas ?? []),
      lado.pilhaExigida ?? '', JSON.stringify(lado.primeiro ?? null), (lado.naFrente ?? []).join(','), (lado.extremos ?? []).join(','),
      JSON.stringify(lado.juntos ?? []), `${r.x1},${r.y1},${r.x2},${r.y2}`, espinha ? `${retEspinha.x1},${retEspinha.y1},${retEspinha.x2},${retEspinha.y2},${i},${hubDoAndar}` : '-',
    ].join('|');
    if (!cx.memoria.has(chave)) {
      const comAcesso = espinha ? { ...lado, notaExtra: notaDeAcesso(lado, r, i, eixo, retEspinha, hubDoAndar, cx) } : lado;
      cx.memoria.set(chave, fileirasCandidatas(comAcesso, r, cx, K));
    }
    return cx.memoria.get(chave);
  });
  if (listas.some((l) => !l.length)) return null;
  const pares = [];
  for (let i = 0; i < listas[0].length; i += 1) {
    for (let j = 0; j < listas[1].length; j += 1) pares.push([i, j, (listas[0][i]?.nota ?? 0) + (listas[1][j]?.nota ?? 0)]);
  }
  pares.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
  let melhor = null;
  const arvoreDoLado = (indice, arvore) => (faixa && escadaNoLado.indice === indice ? faixa.envolver(arvore) : arvore);
  // orçamento de contas (para o celular não demorar): passando de 500 andares avaliados, só as 3 melhores combinações
  const combinacoes = cx.avaliacoes > 500 ? 3 : cx.combinacoes;
  for (const [i, j] of pares.slice(0, combinacoes)) {
    cx.avaliacoes += 1;
    const nos = [];
    if (lados[0]) nos.push({ no: arvoreDoLado(0, listas[0][i].arvore), fixo: fixoDoPrimeiro ?? null });
    if (espinha) nos.push({ no: espinha.arvore, fixo: espinha.largura });
    if (lados[1]) nos.push({ no: arvoreDoLado(1, listas[1][j].arvore), fixo: null });
    if (fixoDoPrimeiro != null && lados[0] && !lados[1] && !espinha) nos[0].fixo = null;
    const arvore = nos.length === 1 ? nos[0].no : corteFixo(eixo, nos);
    const r = avaliarPavimento(arvore, usados, cx, { superior, hub });
    if (r && (!melhor || r.nota < melhor.nota)) melhor = { ...r, arvore, retEspinha };
  }
  return melhor;
}

function espinhaDe(comodo, cx) {
  return { largura: cx.ref.circulacao.largura, arvore: folha(comodo, cx) };
}

/**
 * Nota extra de uma fileira que encosta na espinha: cada cômodo que não é servido por outro do mesmo lado precisa
 * encostar na circulação com espaço para a porta.
 */
function notaDeAcesso(lado, retLado, indice, eixo, retEspinha, hub, cx) {
  const longo = eixo === 'y' ? ['x1', 'x2'] : ['y1', 'y2'];
  const faixa = [retEspinha[longo[0]], retEspinha[longo[1]]];
  const borda = eixo === 'y' ? (indice === 0 ? 'y2' : 'y1') : (indice === 0 ? 'x2' : 'x1');
  const ids = new Set(lado.comodos.map((c) => c.id));
  const precisam = lado.comodos.filter((c) => !(c.anfitriao && ids.has(c.anfitriao)) && c.id !== hub
    && !['garagem', 'varanda', 'vao'].includes(c.tipo));
  return (rets) => {
    let nota = 0;
    for (const c of precisam) {
      const r = rets.get(c.id);
      if (!r) continue;
      const sobra = r[borda] === retLado[borda] ? Math.min(r[longo[1]], faixa[1]) - Math.max(r[longo[0]], faixa[0]) : 0;
      if (sobra < 100) nota += 150;
    }
    return nota;
  };
}

function contarIntimos(comodos) {
  return comodos.filter((c) => INTIMOS_PRINCIPAIS.has(c.tipo) || (c.tipo === 'banheiro' && !c.anfitriao)
    || (c.tipo === 'banheiro-suite' && !c.anfitriao)).length;
}

function hallCriado(cx, base) {
  return { ...criado('planta-hall', 'circulacao', 'Circulação', cx.ref.circulacao.hall * 130), hall: true, ...(base || {}) };
}

function corredorCriado(cx, comprimento) {
  return criado('planta-corredor', 'circulacao', cx.ref.tipos.circulacao.nome, cx.ref.circulacao.largura * comprimento);
}

/** Casa de um andar: famílias A (faixas), B (colunas) com e sem corredor. */
function candidatosDaCasa(familia, comodos, cx) {
  // além da arrumação de sempre, o banheiro social e/ou o último quarto podem ir para o lado da sala quando o lado
  // dos quartos fica apertado (quarto na frente é comum)
  const banheiro = comodos.find((c) => c.tipo === 'banheiro' && !c.anfitriao);
  const quartos = comodos.filter((c) => c.tipo === 'quarto');
  const ultimo = contarIntimos(comodos) >= 3 && quartos.length ? quartos[quartos.length - 1] : null;
  // só vale tentar quando os quartos não cabem lado a lado com as larguras de referência
  const garagem = comodos.find((c) => c.tipo === 'garagem');
  const comprimento = familia === 'faixas' ? larg(cx.I) : comp(cx.I) - (garagem ? cx.ref.garagem.comprimento + cx.PI : 0);
  const fileira = comodos.filter((c) => INTIMOS_PRINCIPAIS.has(c.tipo) || c === banheiro);
  const necessario = fileira.reduce((s, c) => s + cx.ref.tipos[c.tipo].largura + cx.PI, 0) - cx.PI;
  const apertado = necessario > comprimento;
  const movidos = [[], ...(apertado && banheiro ? [[banheiro.id]] : []), ...(apertado && ultimo ? [[ultimo.id]] : []), ...(apertado && banheiro && ultimo ? [[banheiro.id, ultimo.id]] : [])];
  const candidatos = movidos.flatMap((m) => candidatosDaCasaCom(familia, comodos, cx, new Set(m)));
  if (familia === 'faixas') {
    // lote estreito: uma ala (os cômodos enfileirados com o corredor ao lado); casa grande: duas alas
    if (larg(cx.I) < 600) candidatos.push(...candidatosComAlas(comodos, cx, 1));
    const intimos = comodos.filter((c) => ['quarto', 'suite', 'banheiro', 'banheiro-suite', 'closet'].includes(c.tipo));
    if (contarIntimos(intimos) >= 4 && larg(cx.I) >= 2 * cx.ref.tipos.quarto.largura + cx.ref.circulacao.largura + 2 * cx.PI) {
      candidatos.push(...candidatosComAlas(comodos, cx, 2));
    }
  }
  return candidatos;
}

const TIPOS_INTIMOS = new Set(['quarto', 'suite', 'banheiro', 'banheiro-suite', 'closet']);

/**
 * Casa com alas: a parte social numa faixa na frente e, atrás dela, um corredor da frente para o fundo com os cômodos
 * enfileirados de um lado (lote estreito: uma ala, com a cozinha, o banheiro e os quartos) ou dos dois lados (casa com
 * muitos quartos: duas alas, para o quarto não virar um vagão).
 */
function candidatosComAlas(comodos, cx, alas) {
  const Q = quadros();
  const programado = comodos.find((c) => c.tipo === 'circulacao');
  const resto = comodos.filter((c) => c !== programado);
  const sala = resto.find((c) => c.tipo === 'sala');
  if (!sala) return [];
  const varanda = resto.find((c) => c.tipo === 'varanda');
  const garagem = resto.find((c) => c.tipo === 'garagem');
  const frente = alas === 1
    ? resto.filter((c) => c === sala || c === varanda || c === garagem || (c.tipo === 'lavabo' && c.anfitriao === sala.id))
    : resto.filter((c) => !TIPOS_INTIMOS.has(c.tipo));
  const atras = resto.filter((c) => !frente.includes(c));
  if (!atras.length) return [];
  const corredor = programado ? { ...programado } : criado('planta-corredor', 'circulacao', cx.ref.tipos.circulacao.nome, 1);
  const usados = [...resto, corredor];
  const hub = hubDoPavimento(usados, false);

  // a faixa da frente
  const opcoesDaFrente = {};
  if (alas === 1) {
    if (garagem && larg(cx.I) < cx.ref.garagem.larguraPorVaga * Math.max(1, cx.base.vagas || 1) + cx.PI + cx.ref.tipos.sala.largura) {
      opcoesDaFrente.pilhas = [[garagem.id, sala.id], ...(varanda ? [] : [])];
      opcoesDaFrente.pilhaExigida = garagem.id;
    } else if (varanda) opcoesDaFrente.pilhas = [[varanda.id, sala.id]];
  } else {
    const { cozinha } = separar(frente);
    const pilhas = [];
    if (varanda) pilhas.push([varanda.id, sala.id]);
    if (garagem && cx.prefs.garagemNaFrente !== false) {
      for (const alvo of frente.filter((c) => ['cozinha', 'escritorio', 'gourmet', 'ambiente'].includes(c.tipo))) pilhas.push([garagem.id, alvo.id]);
    }
    Object.assign(opcoesDaFrente, {
      pilhas,
      pilhaExigida: garagem && cx.prefs.garagemNaFrente === true ? garagem.id : null,
      extremos: garagem ? [garagem.id] : [],
      juntos: [...(cozinha ? [[sala.id, cozinha.id]] : []), ...(varanda ? [[varanda.id, sala.id]] : [])],
    });
  }
  const ladoFrente = ladoDe(frente, Q.frente, opcoesDaFrente);

  // as alas: os grupos (cômodo e o que é dele) repartidos pelo peso
  const grupos = [];
  for (const c of atras) {
    if (c.anfitriao && atras.some((x) => x.id === c.anfitriao)) continue;
    grupos.push([c, ...atras.filter((x) => x.anfitriao === c.id)]);
  }
  const pesoDe = (g) => g.reduce((t, c) => t + c.alvo, 0);
  let ladosDasAlas;
  let fracaoDasAlas = 1;
  if (alas === 1) {
    const opcoes = {};
    const cozinha = atras.find((c) => c.tipo === 'cozinha');
    if (cozinha) opcoes.primeiro = { ids: [cozinha.id], depoisDe: {} };
    // a área de serviço (e a despensa) da sala e cozinha juntas, que ficou na frente, vai para a ponta da ala junto
    // dela, e não para o meio dos quartos
    const vaoFixo = {};
    for (const c of atras) if ((c.tipo === 'servico' || c.tipo === 'despensa') && c.anfitriao && frente.some((f) => f.id === c.anfitriao)) vaoFixo[c.id] = 0;
    if (Object.keys(vaoFixo).length) opcoes.vaoFixo = vaoFixo;
    ladosDasAlas = [ladoDe(atras, Q.esquerda, opcoes)];
  } else {
    grupos.sort((a, b) => pesoDe(b) - pesoDe(a) || a[0].ordem - b[0].ordem);
    const metade = [[], []];
    const pesos = [0, 0];
    for (const g of grupos) {
      const k = pesos[0] <= pesos[1] ? 0 : 1;
      metade[k].push(...g);
      pesos[k] += pesoDe(g);
    }
    if (!metade[0].length || !metade[1].length) return [];
    const ordenar = (l) => l.sort((a, b) => a.ordem - b.ordem);
    ladosDasAlas = [ladoDe(ordenar(metade[0]), Q.esquerda, {}), ladoDe(ordenar(metade[1]), Q.direita, {})];
    fracaoDasAlas = pesos[0] / Math.max(1, pesos[0] + pesos[1]);
  }

  const resultados = [];
  // casa com duas alas: o banheiro social pode ficar no fim do corredor (com janela no fundo), sem virar uma faixa
  // da largura da ala
  const banheiroNoFim = alas === 2 ? atras.find((c) => c.tipo === 'banheiro' && !c.anfitriao) : null;
  const variantes = [null, ...(banheiroNoFim ? [banheiroNoFim] : [])];
  for (const noFim of variantes) {
    let lados = ladosDasAlas;
    let fracao = fracaoDasAlas;
    if (noFim) {
      const semEle = (lado) => lado.comodos.filter((c) => c !== noFim);
      const l0 = semEle(ladosDasAlas[0]);
      const l1 = semEle(ladosDasAlas[1]);
      if (!l0.length || !l1.length) continue;
      lados = [ladoDe(l0, Q.esquerda, {}), ladoDe(l1, Q.direita, {})];
      fracao = lados[0].peso / Math.max(1, lados[0].peso + lados[1].peso);
    }
    resultados.push(...alasMontadas({ alas, lados, fracao, noFim, ladoFrente, resto, corredor, usados, hub, cx }));
  }
  return resultados;
}

function alasMontadas({ alas, lados: ladosDasAlas, fracao: fracaoDasAlas, noFim, ladoFrente, resto, corredor, usados, hub, cx }) {
  const I = cx.I;
  const PI = cx.PI;
  const larguraDoCorredor = noFim ? Math.max(cx.ref.circulacao.largura, cx.ref.tipos[noFim.tipo].largura) : cx.ref.circulacao.largura;
  const C = larguraDoCorredor;
  const fundoDoFim = noFim ? Math.max(cx.ref.tipos[noFim.tipo].largura, Math.ceil((noFim.alvo * cx.escala) / C / 5) * 5) : 0;
  const pesoDaFrente = ladoFrente.peso;
  const pesoDeTras = ladosDasAlas.reduce((s, l) => s + l.peso, 0) + (noFim ? noFim.alvo : 0);
  const livre = comp(I) - PI;
  const resultados = [];
  const K = 4;
  for (const fator of [1, 0.85, 1.15]) {
    const fundoDaFrente = Math.round(limitar((livre * pesoDaFrente * fator) / Math.max(1, pesoDaFrente + pesoDeTras), 300, livre - 300));
    const retFrente = { x1: I.x1, y1: I.y2 - fundoDaFrente, x2: I.x2, y2: I.y2 };
    const yCostas = I.y2 - fundoDaFrente - PI;
    let rets;
    let retCorredor;
    if (alas === 1) {
      rets = [{ x1: I.x1, y1: I.y1, x2: I.x2 - C - PI, y2: yCostas }];
      retCorredor = { x1: I.x2 - C, y1: I.y1, x2: I.x2, y2: yCostas };
    } else {
      const largura = larg(I) - C - 2 * PI;
      const esquerda = Math.round(largura * limitar(fracaoDasAlas, 0.3, 0.7));
      rets = [{ x1: I.x1, y1: I.y1, x2: I.x1 + esquerda, y2: yCostas }, { x1: I.x1 + esquerda + C + 2 * PI, y1: I.y1, x2: I.x2, y2: yCostas }];
      retCorredor = { x1: I.x1 + esquerda + PI, y1: I.y1, x2: I.x1 + esquerda + PI + C, y2: yCostas };
    }
    if (rets.some((r) => larg(r) < cx.ref.tipos.quarto.largura * 0.9 || comp(r) < 200)) continue;
    if (noFim) {
      if (comp(retCorredor) - fundoDoFim - PI < 200) continue;
      retCorredor = { ...retCorredor, y1: retCorredor.y1 + fundoDoFim + PI };
    }
    // na frente, quem encosta na ponta do corredor tem de ser de passagem (sala, circulação)
    const meio = (retCorredor.x1 + retCorredor.x2) / 2;
    const porId = new Map(resto.map((c) => [c.id, c]));
    const notaDaFrente = (rs) => {
      for (const [id, r] of rs) {
        if (r.y1 !== retFrente.y1 || r.x1 + 40 > meio || meio > r.x2 - 40) continue;
        const c = porId.get(id);
        return c && (PASSAGENS.has(c.tipo) || c.integra) ? 0 : 150;
      }
      return 150;
    };
    const frentes = fileirasCandidatas({ ...ladoFrente, notaExtra: notaDaFrente }, retFrente, cx, K);
    const deTras = ladosDasAlas.map((lado, i) => fileirasCandidatas(
      { ...lado, notaExtra: notaDeAcesso(lado, rets[i], alas === 1 ? 0 : i, 'x', retCorredor, hub, cx) }, rets[i], cx, K,
    ));
    if (!frentes.length || deTras.some((l) => !l.length)) continue;
    const combinacoes = [];
    for (const f of frentes) {
      for (const a of deTras[0]) {
        for (const b of deTras[1] || [null]) combinacoes.push({ f, a, b, nota: f.nota + a.nota + (b?.nota ?? 0) });
      }
    }
    combinacoes.sort((p, q) => p.nota - q.nota);
    for (const { f, a, b } of combinacoes.slice(0, 6)) {
      cx.avaliacoes += 1;
      const doCorredor = noFim
        ? corteFixo('y', [{ no: folha(noFim, cx), fixo: fundoDoFim }, { no: folha(corredor, cx), fixo: null }])
        : folha(corredor, cx);
      const costas = alas === 1
        ? corteFixo('x', [{ no: a.arvore, fixo: null }, { no: doCorredor, fixo: C }])
        : corteFixo('x', [{ no: a.arvore, fixo: larg(rets[0]) }, { no: doCorredor, fixo: C }, { no: b.arvore, fixo: null }]);
      const arvore = corteFixo('y', [{ no: costas, fixo: null }, { no: f.arvore, fixo: fundoDaFrente }]);
      const r = avaliarPavimento(arvore, usados, cx, {});
      if (r) resultados.push({ pavs: [{ ...r, arvore }], nota: r.nota, variante: `alas-${alas}` });
    }
  }
  return resultados;
}

function candidatosDaCasaCom(familia, comodos, cx, movidos, soVariante = null) {
  const Q = quadros();
  const programado = comodos.find((c) => c.tipo === 'circulacao');
  const resto = comodos.filter((c) => c !== programado);
  const todosIntimos = resto.filter((c) => ['quarto', 'suite', 'banheiro', 'banheiro-suite', 'closet'].includes(c.tipo)
    && !(cx.prefs.suiteNoFundo === false && familia === 'faixas' && c.tipo === 'suite'));
  const precisaCorredor = Boolean(programado) || contarIntimos(todosIntimos) >= cx.ref.circulacao.quandoIntimos;
  const intimos = todosIntimos.filter((c) => !movidos.has(c.id));
  const social = resto.filter((c) => !intimos.includes(c));
  const { sala, cozinha } = separar(social);
  const hubSala = social.find((c) => c.tipo === 'sala');
  const varanda = social.find((c) => c.tipo === 'varanda');
  const garagem = social.find((c) => c.tipo === 'garagem');
  const variantes = (precisaCorredor ? ['corredor', 'hall'] : ['nada', 'hall']).filter((v) => !soVariante || v === soVariante);
  const resultados = [];
  for (const variante of variantes) {
    const hall = variante === 'hall' ? hallCriado(cx, programado ? { id: programado.id, nome: programado.nome, area: programado.area, criado: false, alvo: cx.ref.circulacao.hall * 130 } : null) : null;
    let resultado = null;
    if (familia === 'faixas') {
      const pilhas = [];
      if (varanda && hubSala) pilhas.push([varanda.id, hubSala.id]);
      if (garagem && cx.prefs.garagemNaFrente !== false) {
        for (const alvo of social.filter((c) => ['cozinha', 'escritorio', 'gourmet', 'ambiente'].includes(c.tipo))) pilhas.push([garagem.id, alvo.id]);
      }
      const ladoFrente = ladoDe(social, Q.frente, {
        pilhas,
        pilhaExigida: garagem && cx.prefs.garagemNaFrente === true ? garagem.id : null,
        extremos: garagem ? [garagem.id] : [],
        juntos: [...(sala && cozinha ? [[sala.id, cozinha.id]] : []), ...(varanda && hubSala ? [[varanda.id, hubSala.id]] : [])],
      });
      const ladoFundo = ladoDe([...intimos, ...(hall ? [hall] : [])], Q.fundo, {});
      if (variante === 'corredor') {
        const corredor = programado || corredorCriado(cx, larg(cx.I));
        resultado = melhorAndar({ eixo: 'y', lados: [ladoFundo, ladoFrente], espinha: espinhaDe(corredor, cx), comodos: [...resto, corredor], cx });
      } else {
        resultado = melhorAndar({ eixo: 'y', lados: [ladoFundo, ladoFrente], espinha: null, comodos: [...resto, ...(hall ? [hall] : [])], cx });
      }
    } else {
      // colunas: social e serviço de um lado (sala na frente), íntima do outro (garagem na frente dela)
      const esquerda = social.filter((c) => c !== garagem);
      const ladoEsq = ladoDe(esquerda, Q.esquerda, {
        primeiro: hubSala ? { ids: [hubSala.id], depoisDe: varanda ? { [varanda.id]: hubSala.id } : {} } : null,
        naFrente: varanda ? [varanda.id] : [],
        pilhas: varanda && hubSala ? [[varanda.id, hubSala.id]] : [],
        juntos: sala && cozinha ? [[sala.id, cozinha.id]] : [],
      });
      const direita = [...(garagem ? [garagem] : []), ...intimos, ...(hall ? [hall] : [])];
      const pilhasDaGaragem = garagem ? intimos.filter((c) => ['quarto', 'suite'].includes(c.tipo)).map((c) => [garagem.id, c.id]) : [];
      const ladoDir = ladoDe(direita, Q.direita, { primeiro: garagem ? { ids: [garagem.id], depoisDe: {} } : null, pilhas: pilhasDaGaragem });
      if (variante === 'corredor') {
        const corredor = programado || corredorCriado(cx, comp(cx.I));
        resultado = melhorAndar({ eixo: 'x', lados: [ladoEsq, ladoDir], espinha: espinhaDe(corredor, cx), comodos: [...resto, corredor], cx });
      } else {
        resultado = melhorAndar({ eixo: 'x', lados: [ladoEsq, ladoDir], espinha: null, comodos: [...resto, ...(hall ? [hall] : [])], cx });
      }
    }
    if (resultado) resultados.push({ pavs: [resultado], nota: resultado.nota, variante });
  }
  return resultados;
}

/** Programa sem sala e quartos (ampliação, edícula, área gourmet, galpão): uma fileira só. */
function candidatosSimples(familia, comodos, cx) {
  const Q = quadros();
  const hub = hubDoPavimento(comodos, false);
  const hubC = comodos.find((c) => c.id === hub);
  const resultados = [];
  const precisaHall = comodos.filter((c) => cx.ref.tipos[c.tipo].permanencia).length >= 2;
  for (const comHall of precisaHall ? [false, true] : [false]) {
    const lista = [...comodos, ...(comHall ? [hallCriado(cx)] : [])];
    let r = null;
    if (familia === 'faixas') {
      r = melhorAndar({ eixo: 'y', lados: [ladoDe(lista, Q.unica, {}), null], espinha: null, comodos: lista, cx });
    } else if (familia === 'colunas') {
      r = melhorAndar({ eixo: 'x', lados: [ladoDe(lista, Q.unicaFundo, { primeiro: { ids: [hub], depoisDe: {} } }), null], espinha: null, comodos: lista, cx });
    } else {
      const outros = lista.filter((c) => c.id !== hub);
      if (!outros.length) continue;
      const fundo = ladoDe(outros, Q.unica, {});
      const frente = ladoDe([hubC], Q.frente, {});
      if (!fundo || !frente) continue;
      r = melhorAndar({ eixo: 'y', lados: [fundo, frente], espinha: null, comodos: lista, cx });
    }
    if (r) resultados.push({ pavs: [r], nota: r.nota });
  }
  return [...resultados, ...candidatosDeCanto(familia, comodos, cx)];
}

/**
 * Programa pequeno com banheiro, lavabo (ou, no galpão, banheiro e escritório): os pequenos ficam numa coluna de canto
 * com a largura de referência, e o que sobra dela vira depósito; o resto ocupa o outro lado. Com outro cômodo além do
 * principal (edícula: garagem e cômodo), sai também a variante em que esse cômodo divide a coluna com os pequenos.
 */
function candidatosDeCanto(familia, comodos, cx) {
  const hub = hubDoPavimento(comodos, false);
  const galpao = comodos.some((c) => c.tipo === 'vao');
  const vaiProCanto = (c) => c.id !== hub && (PEQUENOS.has(c.tipo) || (galpao && c.tipo !== 'vao'));
  const canto = comodos.filter(vaiProCanto).map((c) => ({ ...c, anfitriao: null }));
  const resto = comodos.filter((c) => !vaiProCanto(c));
  if (!canto.length || !resto.length || familia === 'fundos') return [];
  const resultados = colunaDeCanto(familia, canto, resto, hub, null, cx);
  const hubC = resto.find((c) => c.id === hub);
  const outros = resto.filter((c) => c.id !== hub);
  if (hubC && outros.length) {
    const maximo = larg(cx.I) - cx.ref.tipos[hubC.tipo].largura - cx.PI;
    resultados.push(...colunaDeCanto(familia, [...outros, ...canto], [hubC], hub, maximo, cx));
  }
  return resultados;
}

function colunaDeCanto(familia, canto, resto, hub, maximo, cx) {
  const Q = quadros();
  const profundidade = comp(cx.I);
  const soma = canto.reduce((t, c) => t + c.alvo * cx.escala, 0);
  const larguraDeReferencia = Math.max(...canto.map((c) => cx.ref.tipos[c.tipo].largura));
  let largura = Math.max(larguraDeReferencia, Math.ceil(soma / Math.max(1, profundidade - cx.PI * (canto.length - 1)) / 5) * 5);
  if (maximo !== null) largura = Math.min(largura, Math.floor(maximo / 5) * 5);
  if (largura > larg(cx.I) / 2 || largura < 0.85 * larguraDeReferencia) return [];
  const sobra = profundidade - cx.PI * canto.length - Math.round(soma / largura);
  const coluna = [...canto, ...(sobra >= 150 ? [criado('planta-deposito', 'deposito', cx.ref.tipos.deposito.nome, sobra * largura)] : [])];
  const ladoCanto = ladoDe(coluna.map((c) => ({ ...c, hall: false })), Q.unicaFundo, {});
  const lista = [...resto, ...coluna];
  if (familia === 'faixas') {
    const r = melhorAndar({ eixo: 'x', lados: [ladoCanto, ladoDe(resto, Q.unica, {})], espinha: null, fixoDoPrimeiro: largura, comodos: lista, cx });
    return r ? [{ pavs: [r], nota: r.nota }] : [];
  }
  const ladoResto = ladoDe(resto, Q.unicaFundo, { primeiro: { ids: [hub], depoisDe: {} } });
  const r = melhorAndar({ eixo: 'x', lados: [ladoResto, ladoCanto], espinha: null, fixoDoPrimeiro: larg(cx.I) - largura - cx.PI, comodos: lista, cx });
  return r ? [{ pavs: [r], nota: r.nota }] : [];
}

/** Sobrado: a mesma espinha (escada + circulação) em todos os andares, com a escada no mesmo lugar. */
function candidatosDoSobrado(familia, programas, cx, integrar) {
  const Q = quadros();
  const escada = criado('planta-escada', 'escada', cx.ref.tipos.escada.nome, cx.ref.escada.largura * cx.ref.escada.comprimento);
  const eixo = familia === 'faixas' ? 'y' : 'x';
  const comprimentoDaEspinha = eixo === 'y' ? larg(cx.I) : comp(cx.I);
  if (comprimentoDaEspinha < cx.ref.escada.comprimento + cx.PI + cx.ref.circulacao.largura) return [];
  const resultados = [];
  let terreoComodos = programas[0].comodos;
  if (integrar) {
    terreoComodos = integrarCozinha(terreoComodos);
    if (!terreoComodos) return [];
  }
  const ladosDoTerreo = (lista) => {
    const { sala, cozinha } = separar(lista);
    const hubSala = lista.find((c) => c.tipo === 'sala');
    const varanda = lista.find((c) => c.tipo === 'varanda');
    const garagem = lista.find((c) => c.tipo === 'garagem');
    const juntos = varanda && hubSala ? [[varanda.id, hubSala.id]] : [];
    // o lavabo vai com a parte molhada (cozinha e área de serviço): sozinho numa faixa, ele viraria um corredor
    // de 2 a 20 m²; um lado só com cômodos pequenos junta-se ao outro (a escada fica no lado que sobrar)
    const soPequenos = (l) => l.length > 0 && l.every((c) => PEQUENOS.has(c.tipo));
    const MOLHADOS = ['cozinha', 'servico', 'despensa', 'gourmet'];
    if (familia === 'faixas') {
      let fundo = lista.filter((c) => MOLHADOS.includes(c.tipo));
      if (fundo.some((c) => c.tipo === 'cozinha' || c.tipo === 'servico')) fundo.push(...lista.filter((c) => c.tipo === 'lavabo'));
      if (!fundo.length || soPequenos(fundo)) fundo = lista.filter((c) => ['escritorio', 'ambiente', 'comodo'].includes(c.tipo) || PEQUENOS.has(c.tipo));
      if (soPequenos(fundo)) fundo = [];
      const frente = lista.filter((c) => !fundo.includes(c));
      const pilhas = varanda && hubSala ? [[varanda.id, hubSala.id]] : [];
      return [
        ladoDe(fundo, Q.fundo, {}),
        ladoDe(frente, Q.frente, { pilhas, extremos: garagem ? [garagem.id] : [], juntos }),
      ];
    }
    let esq = lista.filter((c) => ['sala', 'cozinha', 'varanda', 'servico', 'despensa', 'lavabo'].includes(c.tipo));
    if (esq.length === lista.length) esq = esq.filter((c) => !['cozinha', 'servico', 'despensa', 'lavabo'].includes(c.tipo));
    if (soPequenos(lista.filter((c) => !esq.includes(c)))) esq = lista;
    const dir = lista.filter((c) => !esq.includes(c));
    return [
      ladoDe(esq, Q.esquerda, {
        primeiro: hubSala && esq.includes(hubSala) ? { ids: [hubSala.id], depoisDe: varanda ? { [varanda.id]: hubSala.id } : {} } : null,
        naFrente: varanda && esq.includes(varanda) ? [varanda.id] : [],
        pilhas: varanda && hubSala && esq.includes(hubSala) ? [[varanda.id, hubSala.id]] : [],
        juntos: [...(sala && cozinha && esq.includes(cozinha) ? [[sala.id, cozinha.id]] : []), ...juntos],
      }),
      ladoDe(dir, Q.direita, { primeiro: garagem ? { ids: [garagem.id], depoisDe: {} } : null }),
    ];
  };
  const gruposDe = (lista) => {
    const grupos = [];
    for (const c of lista) {
      if (c.tipo === 'circulacao') continue;
      if (c.anfitriao && lista.some((x) => x.id === c.anfitriao)) continue;
      grupos.push([c, ...lista.filter((x) => x.anfitriao === c.id)]);
    }
    return grupos;
  };
  const ladosDeCima = (lista, fracao) => {
    const grupos = gruposDe(lista);
    grupos.sort((a, b) => b.reduce((s, c) => s + c.alvo, 0) - a.reduce((s, c) => s + c.alvo, 0) || a[0].ordem - b[0].ordem);
    const total = grupos.reduce((s, g) => s + g.reduce((t, c) => t + c.alvo, 0), 0);
    const metade = [[], []];
    const pesos = [0, 0];
    for (const g of grupos) {
      const p = g.reduce((s, c) => s + c.alvo, 0);
      const k = pesos[0] / Math.max(1, fracao * total) <= pesos[1] / Math.max(1, (1 - fracao) * total) ? 0 : 1;
      metade[k].push(...g);
      pesos[k] += p;
    }
    const ordenar = (l) => l.sort((a, b) => a.ordem - b.ordem);
    const [l0, l1] = familia === 'faixas' ? [Q.fundo, Q.frente] : [Q.esquerda, Q.direita];
    return [ladoDe(ordenar(metade[0]), l0, {}), ladoDe(ordenar(metade[1]), l1, {})];
  };
  // um lado só (a espinha encosta na parede, no mesmo lugar em todos os andares)
  const ladoUnico = (lista, terreo) => {
    const semCirculacao = lista.filter((c) => c.tipo !== 'circulacao');
    if (familia === 'faixas') {
      const hubSala = semCirculacao.find((c) => c.tipo === 'sala');
      const varanda = semCirculacao.find((c) => c.tipo === 'varanda');
      return [null, ladoDe(semCirculacao, Q.frente, terreo && varanda && hubSala ? { pilhas: [[varanda.id, hubSala.id]], juntos: [[varanda.id, hubSala.id]] } : {})];
    }
    const hubSala = semCirculacao.find((c) => c.tipo === 'sala');
    return [ladoDe(semCirculacao, Q.esquerda, terreo && hubSala ? { primeiro: { ids: [hubSala.id], depoisDe: {} } } : {}), null];
  };

  const terreoLados = ladosDoTerreo(terreoComodos);
  const t0 = terreoLados[0]?.peso ?? 0;
  const t1 = terreoLados[1]?.peso ?? 0;
  const fracaoDoTerreo = t0 + t1 > 0 ? t0 / (t0 + t1) : 0.5;
  const patamar = criado('planta-patamar', 'circulacao', 'Patamar', 1);
  const larguraDoTopo = (eixo === 'y' ? comp(cx.I) : larg(cx.I)) - cx.ref.circulacao.largura - 2 * cx.PI;
  const pesoDaEscada = cx.ref.escada.largura * 400;
  // divisões testadas: a do térreo e algumas fixas; os andares de cima se repartem para a mesma divisão
  const divisoes = [...new Set([fracaoDoTerreo, 0.4, 0.5, 0.6].map((f) => Math.round(limitar(f, 0.2, 0.8) * 50) / 50))];
  const montagens = [];
  for (const fracao of divisoes) {
    const cimas = programas.slice(1).map((p) => ladosDeCima(p.comodos, fracao));
    const doisLados = [terreoLados, ...cimas].every(([a, b]) => a && b);
    const ladosPorAndar = doisLados
      ? [terreoLados, ...cimas]
      : [ladoUnico(terreoComodos, true), ...programas.slice(1).map((p) => ladoUnico(p.comodos, false))];
    if (ladosPorAndar.some(([a, b]) => !a && !b)) continue;
    montagens.push({ fracao, doisLados, ladosPorAndar });
    if (!doisLados) break;
  }

  for (const { fracao: alvo, doisLados, ladosPorAndar } of montagens) {
    for (const indice of [0, 1]) {
      if (ladosPorAndar.some((l) => !l[indice])) continue;
      const fixo = doisLados ? Math.round(larguraDoTopo * alvo) + (indice === 0 ? 1 : -1) * Math.round(pesoDaEscada / Math.max(1, eixo === 'y' ? larg(cx.I) : comp(cx.I)) / 2) : null;
      for (const posicao of ['inicio', 'fim']) {
        const pavs = [];
        let nota = 0;
        let falhou = false;
        programas.forEach((prog, i) => {
          if (falhou) return;
          const superior = i > 0;
          const lista = superior ? prog.comodos : terreoComodos;
          const programado = lista.find((c) => c.tipo === 'circulacao');
          const circulacao = superior
            ? (programado || criado('planta-corredor', 'circulacao', cx.ref.tipos.circulacao.nome, 1))
            : criado('planta-circulacao', 'circulacao', 'Circulação', 1);
          const usados = [...lista.filter((c) => c !== programado), circulacao];
          const r = melhorAndar({
            eixo, lados: ladosPorAndar[i], espinha: espinhaDe(circulacao, cx), fixoDoPrimeiro: fixo, comodos: usados, cx, superior,
            escadaNoLado: { indice, posicao, escada, patamar },
          });
          if (!r) {
            falhou = true;
            return;
          }
          pavs.push({ ...r, nome: prog.nome });
          nota += r.nota;
        });
        if (!falhou) resultados.push({ pavs, nota });
      }
    }
  }
  return resultados;
}

// ───────────────────────── saída: a opção montada ─────────────────────────

function partesDaIntegrada(c, r, pav, cx) {
  // a cozinha fica na ponta mais longe da entrada (ou junto da área de serviço)
  const principal = pav.portas.find((p) => p.principal);
  const servico = pav.comodos.find((x) => (x.tipo === 'servico' || x.tipo === 'despensa') && x.anfitriao === c.id);
  const deitado = larg(r) >= comp(r);
  const total = deitado ? larg(r) : comp(r);
  const tamCozinha = Math.max(1, Math.round((total * c.alvoCozinha) / (c.alvoSala + c.alvoCozinha)));
  const centro = (q) => (deitado ? (q.x1 + q.x2) / 2 : (q.y1 + q.y2) / 2);
  const meio = deitado ? (r.x1 + r.x2) / 2 : (r.y1 + r.y2) / 2;
  let cozinhaNoFim = true;
  // quem entra pela rua não cai dentro da cozinha: com a porta numa das pontas, a cozinha vai para a outra; com a
  // porta no meio, a área de serviço (quando fica claramente de um lado) puxa a cozinha para perto dela
  const entrada = principal ? centro(principal) - meio : 0;
  const lado = servico ? centro(pav.rets.get(servico.id)) - meio : 0;
  if (principal && Math.abs(entrada) > total * 0.1) cozinhaNoFim = entrada < 0;
  else if (servico && Math.abs(lado) > total * 0.1) cozinhaNoFim = lado > 0;
  else if (principal) cozinhaNoFim = entrada <= 0;
  const corteEm = cozinhaNoFim ? (deitado ? r.x2 : r.y2) - tamCozinha : (deitado ? r.x1 : r.y1) + tamCozinha;
  const cozinha = deitado
    ? (cozinhaNoFim ? { x1: corteEm, y1: r.y1, x2: r.x2, y2: r.y2 } : { x1: r.x1, y1: r.y1, x2: corteEm, y2: r.y2 })
    : (cozinhaNoFim ? { x1: r.x1, y1: corteEm, x2: r.x2, y2: r.y2 } : { x1: r.x1, y1: r.y1, x2: r.x2, y2: corteEm });
  const sala = deitado
    ? (cozinhaNoFim ? { x1: r.x1, y1: r.y1, x2: corteEm, y2: r.y2 } : { x1: corteEm, y1: r.y1, x2: r.x2, y2: r.y2 })
    : (cozinhaNoFim ? { x1: r.x1, y1: r.y1, x2: r.x2, y2: corteEm } : { x1: r.x1, y1: corteEm, x2: r.x2, y2: r.y2 });
  const { profundidade, passagem } = cx.ref.bancada;
  let bancada = null;
  const atravessa = deitado ? comp(r) : larg(r);
  // a bancada tem até 2,40 e deixa passagem nas duas pontas (não corta a sala nem corre até a parede)
  const livre = atravessa - 2 * passagem;
  if ((deitado ? larg(cozinha) : comp(cozinha)) >= profundidade + 90 && livre >= 100) {
    const p0 = cozinhaNoFim ? corteEm : corteEm - profundidade;
    const tamanho = Math.min(cx.ref.bancada.comprimentoMaximo ?? 240, livre);
    const a0 = (deitado ? r.y1 : r.x1) + Math.round((atravessa - tamanho) / 2);
    bancada = deitado
      ? { x1: p0, y1: a0, x2: p0 + profundidade, y2: a0 + tamanho }
      : { x1: a0, y1: p0, x2: a0 + tamanho, y2: p0 + profundidade };
  }
  const caixa = (q, tipo, nome) => ({ tipo, nome, x: q.x1, y: q.y1, largura: larg(q), comprimento: comp(q), x1: q.x1, y1: q.y1, x2: q.x2, y2: q.y2 });
  return { partes: [caixa(sala, 'sala', c.nomeSala), caixa(cozinha, 'cozinha', c.nomeCozinha)], bancada };
}

function montarPavimento(resultado, nome, cx) {
  const { pav } = resultado;
  const comodos = pav.comodos.map((c) => {
    const r = pav.rets.get(c.id);
    const area = areaM2(larg(r) * comp(r));
    const saida = {
      id: c.id, tipo: c.tipo, nome: c.nome, zona: c.zona,
      x: r.x1, y: r.y1, largura: larg(r), comprimento: comp(r), area,
      areaDaObra: c.criado ? null : (c.area ?? null),
      criado: Boolean(c.criado),
    };
    if (c.integra) {
      const { partes, bancada } = partesDaIntegrada(c, r, pav, cx);
      saida.integra = true;
      saida.une = [...c.une];
      saida.partes = partes;
      if (bancada) saida.bancada = { x: bancada.x1, y: bancada.y1, largura: larg(bancada), comprimento: comp(bancada) };
    }
    return saida;
  });
  const andar = {
    nome,
    largura: cx.base.W,
    comprimento: cx.base.L,
    comodos,
    paredes: pav.paredes.map((p, i) => ({ id: `parede-${i + 1}`, ...p, comprimento: p.orientacao === 'h' ? p.x2 - p.x1 : p.y2 - p.y1 })),
    portas: pav.portas.map((p) => ({ ...p })),
    janelas: pav.janelas.map((j) => ({ ...j })),
  };
  const escada = comodos.find((c) => c.tipo === 'escada');
  if (escada) andar.escada = desenhoDaEscada(escada, cx);
  return andar;
}

/**
 * A escada em "U" para quem desenha: o eixo é o do comprimento (o dos lances); o patamar fica na ponta encostada
 * na parede de fora (patamarNoFim: na ponta de maior coordenada); o primeiro lance (o que sai do andar de baixo)
 * é o 'a' (menor coordenada no outro eixo) ou o 'b'. Igual em todos os andares.
 */
function desenhoDaEscada(escada, cx) {
  const ref = cx.ref.escada;
  const eixo = escada.largura > escada.comprimento ? 'x' : 'y';
  const desenho = {
    x: escada.x, y: escada.y, largura: escada.largura, comprimento: escada.comprimento, eixo, degraus: ref.degraus,
  };
  if (ref.forma !== 'U') return desenho;
  const I = cx.I;
  const [p1, p2, l1, l2] = eixo === 'y'
    ? [escada.y - I.y1, I.y2 - (escada.y + escada.comprimento), escada.x - I.x1, I.x2 - (escada.x + escada.largura)]
    : [escada.x - I.x1, I.x2 - (escada.x + escada.largura), escada.y - I.y1, I.y2 - (escada.y + escada.comprimento)];
  // o primeiro lance fica do lado da parede de fora; o de chegada, do lado de dentro da casa
  return { ...desenho, forma: 'U', lance: ref.lance, patamar: ref.patamar, patamarNoFim: p2 < p1, primeiroLance: l1 <= l2 ? 'a' : 'b' };
}

/** Banheiros que, sem janela, pedem um aviso de ventilação. */
const BANHEIROS_COM_VENTILACAO = new Set(['banheiro', 'banheiro-suite', 'lavabo']);

function fnv(texto) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Chave da distribuição (tipos e posições); com W, a chave da mesma distribuição espelhada. */
function chaveDosComodos(pavimentos, W = null) {
  const x = (c) => (W === null ? c.x : W - c.x - c.largura);
  return pavimentos.map((p) => p.comodos.map((c) => `${c.tipo}:${x(c)},${c.y},${c.largura},${c.comprimento}`).sort().join('|')).join('/');
}

/** Assinatura da opção (muda quando muda qualquer cômodo, porta ou janela). */
export function assinaturaDaOpcao(opcao) {
  const texto = (opcao?.pavimentos || []).map((p) => [
    p.nome, p.largura, p.comprimento,
    (p.comodos || []).map((c) => `${c.id}:${c.tipo}:${c.x},${c.y},${c.largura},${c.comprimento}`).join('|'),
    (p.portas || []).map((d) => `${d.tipo}:${d.x},${d.y},${d.largura},${d.orientacao},${d.abreParaDentroDe ?? ''}`).join('|'),
    (p.janelas || []).map((j) => `${j.x},${j.y},${j.largura}`).join('|'),
  ].join('#')).join('/');
  return fnv(texto);
}

function sujeito(c) {
  if (c.integra) return { texto: 'A sala e a cozinha', ficou: 'ficaram', comprido: 'compridas', estreito: 'estreitas', so: 'só se alcançam' };
  const comA = comArtigo(c.nome);
  const a = comA.startsWith('a ');
  return { texto: maiuscula(comA), ficou: 'ficou', comprido: a ? 'comprida' : 'comprido', estreito: a ? 'estreita' : 'estreito', so: 'só se alcança' };
}

function avisosDaOpcao(pavimentos, cx, candidato = null) {
  const avisos = [];
  const diferencas = [];
  for (const p of pavimentos) {
    for (const c of p.comodos) {
      if (c.areaDaObra && c.areaDaObra > 0) {
        const d = Math.abs(c.area - c.areaDaObra) / c.areaDaObra;
        if (d > 0.15) diferencas.push(`${sujeito(c).texto} ${sujeito(c).ficou} com ${textoDaArea(c.area)} (a obra guarda ${textoDaArea(c.areaDaObra)}).`);
      }
    }
  }
  avisos.push(...diferencas.slice(0, 5));
  if (diferencas.length > 5) avisos.push(`Mais ${diferencas.length - 5} cômodos ficaram com a área diferente da que a obra guarda.`);
  const banheirosSemJanela = [];
  for (const p of pavimentos) {
    const comJanela = new Set(p.janelas.map((j) => j.comodo));
    for (const c of p.comodos) {
      if (BANHEIROS_COM_VENTILACAO.has(c.tipo) && !comJanela.has(c.id)) banheirosSemJanela.push(c.nome);
    }
  }
  if (banheirosSemJanela.length) {
    const nomes = [...new Set(banheirosSemJanela)];
    const lista = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
    avisos.push(`${lista} ${nomes.length === 1 ? 'ficou' : 'ficaram'} sem janela: confira a ventilação (duto ou exaustor) com quem fizer o projeto.`);
  }
  for (const p of pavimentos) {
    const comJanela = new Set(p.janelas.map((j) => j.comodo));
    for (const c of p.comodos) {
      const t = cx.ref.tipos[c.tipo];
      const S = sujeito(c);
      if (t.permanencia && t.janela && !comJanela.has(c.id)) {
        avisos.push(cx.semJanelaEmTodas
          ? `${S.texto} ${S.ficou} sem janela: com estas medidas, nenhuma opção resolve; veja a luz e a ventilação com quem fizer o projeto.`
          : `${S.texto} ${S.ficou} sem janela: escolha outra opção ou mude as medidas.`);
      }
      if (c.tipo === 'servico' && !comJanela.has(c.id)) avisos.push('A área de serviço ficou sem janela: confira a ventilação com quem fizer o projeto.');
      const defeitos = defeitosDoComodo(c, cx);
      const estreito = defeitos.some((d) => d.tipo === 'estreito');
      if (estreito) avisos.push(`${S.texto} ${S.ficou} ${S.estreito} (${metros(Math.min(c.largura, c.comprimento))} m de largura).`);
      if (!estreito && !cx.semProporcao.has(c.tipo) && c.tipo !== 'garagem') {
        const prop = Math.max(c.largura, c.comprimento) / Math.min(c.largura, c.comprimento);
        if (prop > cx.ref.proporcaoMaxima + 1e-9) avisos.push(`${S.texto} ${S.ficou} ${S.comprido} (${metros(c.largura)} × ${metros(c.comprimento)}).`);
      }
      if (c.tipo === 'garagem') {
        const vagas = Math.max(1, cx.base.vagas || 1);
        const minimo = cx.ref.garagem.larguraPorVaga * vagas;
        if (c.largura < minimo - 5) avisos.push(`A garagem ficou com ${metros(c.largura)} de largura: para ${vagas} ${vagas === 1 ? 'vaga' : 'vagas'}, o comum é ${metros(minimo)}.`);
      }
    }
    if (p.comodos.some((c) => c.id === 'planta-corredor' || c.id === 'planta-hall')) {
      if (!avisos.includes('O app pôs uma circulação para ligar os quartos.')) avisos.push('O app pôs uma circulação para ligar os quartos.');
    }
  }
  // quarto e banheiro que só se alcançam pela cozinha ou por um quarto
  for (const r of candidato?.pavs || []) {
    for (const { id, por } of r.pav.passaPor || []) {
      const c = r.pav.porId.get(id);
      const p = r.pav.porId.get(por);
      if (c && p) avisos.push(`${sujeito(c).texto} ${sujeito(c).so} passando ${comArtigo(p.integra ? 'cozinha' : p.nome).replace(/^(o|a) /, (_, a) => (a === 'o' ? 'pelo ' : 'pela '))}: escolha outra opção ou mude as medidas.`);
    }
    for (const id of r.pav.soltas || []) {
      const c = r.pav.porId.get(id);
      if (c) avisos.push(`${sujeito(c).texto} ${sujeito(c).ficou} sem passagem para dentro de casa: escolha outra opção ou mude as medidas.`);
    }
  }
  if (cx.prefs.entradaPelo === 'lado') {
    const principal = pavimentos[0].portas.find((d) => d.principal);
    if (principal && pavimentos[0].paredes[principal.parede].lado === 'frente') avisos.push('A entrada ficou pela frente: nesta opção a sala não encosta na lateral.');
  }
  return avisos;
}

function quadroDeAreas(pavimentos, cx) {
  const comodos = [];
  let util = 0;
  for (const p of pavimentos) {
    for (const c of p.comodos) {
      comodos.push({ id: c.id, nome: c.nome, tipo: c.tipo, area: c.area, pavimento: p.nome });
      util += Math.round(c.area * 10);
    }
  }
  const quadro = {
    comodos,
    // a soma das linhas do quadro (cada cômodo já arredondado), para o total bater com as linhas
    areaUtil: util / 10,
    areaConstruida: areaM2(cx.base.W * cx.base.L * pavimentos.length),
    areaDaObra: cx.base.areaDaObra,
  };
  if (cx.base.areaDoTerreno) quadro.areaDoTerreno = cx.base.areaDoTerreno;
  return quadro;
}

function montarOpcao(id, nome, familia, candidato, cx) {
  let pavimentos = candidato.pavs.map((r, i) => montarPavimento(r, r.nome || (cx.programas[i]?.nome ?? 'Térreo'), cx));
  let opcao = {
    id, nome, familia, largura: cx.base.W, comprimento: cx.base.L, peDireito: cx.base.peDireito,
    pavimentos, quadroDeAreas: quadroDeAreas(pavimentos, cx), avisos: avisosDaOpcao(pavimentos, cx, candidato), assinatura: '',
  };
  if (cx.prefs.espelhar) opcao = espelharOpcao(opcao);
  pavimentos = opcao.pavimentos;
  opcao.assinatura = assinaturaDaOpcao(opcao);
  return opcao;
}

// Fração da largura de referência abaixo da qual o cômodo fica estreito (defeito grave: a opção só sai se não houver
// outra, e com o aviso). Quarto, suíte, escritório e cômodo usam a largura do quarto.
const ESTREITO = Object.freeze({
  sala: 0.85, banheiro: 0.875, 'banheiro-suite': 0.875, lavabo: 0.9, closet: 0.8, despensa: 0.8, servico: 0.8, deposito: 0.7, varanda: 1, gourmet: 0.75,
});
const LARGURA_DO_QUARTO = new Set(['quarto', 'suite', 'escritorio', 'ambiente', 'comodo']);
// Abaixo desta fração da referência o cômodo não dá para usar: a opção não aparece.
const SEM_USO = 0.7;

function larguraDeReferencia(tipo, cx) {
  return LARGURA_DO_QUARTO.has(tipo) ? Math.max(cx.ref.tipos[tipo].largura, cx.ref.tipos.quarto.largura) : cx.ref.tipos[tipo].largura;
}

/**
 * Defeitos de um cômodo montado ({tipo, largura, comprimento, area, areaDaObra}): 'grave' (a opção só sai se não houver
 * outra, com aviso) ou 'semUso' (a opção não sai). Cada defeito: {nivel, tipo: 'estreito'|'comprido'|'grande'|'garagem'}.
 */
function defeitosDoComodo(c, cx) {
  const defeitos = [];
  const t = cx.ref.tipos[c.tipo];
  if (!t) return defeitos;
  const w = c.largura;
  const h = c.comprimento;
  const menor = Math.min(w, h);
  const maior = Math.max(w, h);
  if (c.tipo === 'garagem') {
    const vagas = Math.max(1, cx.base.vagas || 1);
    if (w < 0.8 * cx.ref.garagem.larguraPorVaga) defeitos.push({ nivel: 'semUso', tipo: 'garagem' });
    else if (w < 0.95 * cx.ref.garagem.larguraPorVaga * vagas || h < 0.9 * cx.ref.garagem.comprimento) defeitos.push({ nivel: 'grave', tipo: 'garagem' });
    return defeitos;
  }
  if (c.tipo === 'circulacao') {
    if (menor < cx.ref.circulacao.largura - 5) defeitos.push({ nivel: 'grave', tipo: 'estreito' });
    return defeitos;
  }
  if (c.tipo === 'escada' || c.tipo === 'vao') return defeitos;
  const referencia = larguraDeReferencia(c.tipo, cx);
  const fator = ESTREITO[c.tipo] ?? (t.permanencia ? 0.9 : null);
  if (menor < SEM_USO * referencia) defeitos.push({ nivel: 'semUso', tipo: 'estreito' });
  else if (fator && menor < fator * referencia) defeitos.push({ nivel: 'grave', tipo: 'estreito' });
  if (!cx.semProporcao.has(c.tipo)) {
    const prop = maior / menor;
    const limite = t.permanencia || c.tipo === 'gourmet' ? cx.ref.proporcaoMaxima : 3.2;
    if (prop > 4.5 && !PEQUENOS.has(c.tipo)) defeitos.push({ nivel: 'semUso', tipo: 'comprido' });
    else if (prop > limite + 1e-9) defeitos.push({ nivel: 'grave', tipo: 'comprido' });
  }
  // cômodo pequeno (banheiro, lavabo, closet, despensa, área de serviço) que recebeu a sobra da faixa
  const guardada = Number(c.areaDaObra) || 0;
  if (PEQUENOS.has(c.tipo) && guardada > 0) {
    if (c.area > Math.max(4 * guardada, guardada + 8)) defeitos.push({ nivel: 'semUso', tipo: 'grande' });
    else if (c.area > Math.max(2 * guardada, guardada + 3)) defeitos.push({ nivel: 'grave', tipo: 'grande' });
  }
  return defeitos;
}

/** Os cômodos de um candidato no formato montado (para conferir os defeitos). */
function comodosDoCandidato(candidato) {
  const lista = [];
  for (const r of candidato.pavs) {
    for (const c of r.pav.comodos) {
      const q = r.pav.rets.get(c.id);
      lista.push({ tipo: c.tipo, largura: larg(q), comprimento: comp(q), area: areaM2(larg(q) * comp(q)), areaDaObra: c.criado ? null : c.area });
    }
  }
  return lista;
}

/**
 * Defeitos de um candidato: {graves, semUso, semJanela, caminho}. Graves: cômodo estreito, comprido, garagem estreita,
 * cômodo pequeno com a sobra da faixa, mais os de uso (a opção só sai se não houver outra). Os de uso: semJanela
 * (cômodo de permanência sem janela, em qualquer andar, inclusive a sala e cozinha juntas) e caminho (quarto e banheiro
 * que só se alcançam pela cozinha, pela garagem ou por outro quarto; varanda sem passagem para dentro de casa).
 * Sem uso: a opção não sai.
 */
function defeitosDoCandidato(candidato, cx) {
  let graves = 0;
  let semUso = 0;
  for (const c of comodosDoCandidato(candidato)) {
    for (const d of defeitosDoComodo(c, cx)) {
      if (d.nivel === 'semUso') semUso += 1;
      else graves += 1;
    }
  }
  // os defeitos de uso pesam mais que os de tamanho: a opção que tem mais deles que outra arrumação não aparece
  let semJanela = 0;
  let caminho = 0;
  for (const r of candidato.pavs) {
    caminho += (r.pav.passaPor || []).length + (r.pav.soltas || []).length;
    // cômodo de permanência (quarto, sala, cozinha, a sala e cozinha juntas) sem janela, em qualquer andar
    const comJanela = new Set((r.pav.janelas || []).map((j) => j.comodo));
    for (const c of r.pav.comodos) {
      const t = cx.ref.tipos[c.tipo];
      if (t?.permanencia && t.janela && !comJanela.has(c.id)) semJanela += 1;
    }
  }
  return { graves: graves + semJanela + caminho, semUso, semJanela, caminho };
}

/** Varanda que só tem abertura para fora (sem passagem para dentro de casa). */
function varandasSoltas(pav) {
  return pav.comodos.filter((c) => c.tipo === 'varanda'
    && !pav.portas.some((p) => p.entre.includes(c.id) && !p.entre.includes('fora'))).map((c) => c.id);
}

// ───────────────────────── gerarPlantas ─────────────────────────

/**
 * As opções de planta da obra (até 3), desenhadas pelas regras.
 * @param {Entrada} entrada (entradaDaObra)
 * @param {{cozinhaIntegrada?: boolean, garagemNaFrente?: boolean, suiteNoFundo?: boolean, entradaPelo?: 'frente'|'lado',
 *   espelhar?: boolean}} [preferencias] o que não for desses valores é ignorado
 * @param {object} [referencias] dados/plantas.json (padrão: REFERENCIAS)
 * @returns {{opcoes: object[], avisos: string[], preferencias: object}}
 */
export function gerarPlantas(entrada, preferencias = {}, referencias = REFERENCIAS) {
  const ref = referencias && typeof referencias === 'object' && referencias.tipos ? referencias : REFERENCIAS;
  const prefs = lerPreferencias(preferencias);
  const base = prepararEntrada(entrada, ref);
  if (base.erro) return { opcoes: [], avisos: [base.erro], preferencias: prefs };
  const PE = ref.paredes.externa;
  const cx = {
    ref, prefs, base, PE, PI: ref.paredes.interna,
    I: { x1: PE, y1: PE, x2: base.W - PE, y2: base.L - PE },
    semProporcao: new Set(ref.semProporcaoMaxima),
    fechados: new Set(base.fechados),
    quantasFileiras: 6, combinacoes: 8, ordensPorPilha: 16, limiteDeOrdens: 40, ordensBoas: 4, arranjosPorOrdem: 24, memoria: new Map(), avaliacoes: 0,
    escala: 1,
  };
  const programas = montarPrograma(base, ref);
  cx.programas = programas;
  // fator entre a área que sobra para os cômodos e a soma das áreas guardadas (para a nota comparar justo)
  const somaAlvos = programas[0].comodos.reduce((s, c) => s + c.alvo, 0);
  cx.escala = somaAlvos > 0 ? Math.min(1.6, Math.max(0.6, (larg(cx.I) * comp(cx.I) * 0.93) / somaAlvos)) : 1;

  const avisos = [...base.avisos];
  const comodosTodos = programas.flatMap((p) => p.comodos);
  const quartos = comodosTodos.filter((c) => INTIMOS_PRINCIPAIS.has(c.tipo));
  const minimos = comodosTodos.reduce((s, c) => s + ref.tipos[c.tipo].areaMinima * 10000, 0);
  const disponivel = larg(cx.I) * comp(cx.I) * programas.length * 0.85;
  if (minimos > disponivel && quartos.length) {
    avisos.push(`Com ${textoDaArea(base.areaDaObra).replace(',0 m²', ' m²')} não cabe${quartos.length === 1 ? '' : 'm'} ${quartos.length} ${quartos.length === 1 ? 'quarto' : 'quartos'} de tamanho comum.`);
  }

  const ehCasa = programas[0].comodos.some((c) => c.tipo === 'sala') && comodosTodos.some((c) => INTIMOS_PRINCIPAIS.has(c.tipo));
  const sobrado = programas.length > 1;
  cx.ehCasa = ehCasa || sobrado;
  const temCozinha = Boolean(separar(programas[0].comodos).cozinha && separar(programas[0].comodos).sala);
  const integrarAB = prefs.cozinhaIntegrada === true && temCozinha;

  const gerar = (familia, integrar) => {
    if (sobrado) return candidatosDoSobrado(familia, programas, cx, integrar);
    let lista = programas[0].comodos;
    if (integrar) {
      lista = integrarCozinha(lista);
      if (!lista) return [];
    }
    return ehCasa ? candidatosDaCasa(familia, lista, cx) : candidatosSimples(familia, lista, cx);
  };
  const conferidos = new Map();
  const defeitosDe = (c) => {
    if (!conferidos.has(c)) conferidos.set(c, defeitosDoCandidato(c, cx));
    return conferidos.get(c);
  };
  // o menor número de defeitos de uso entre todas as arrumações: a opção com mais cômodos sem janela (ou mais
  // caminhos ruins) que a melhor arrumação possível não aparece
  let limites = null;
  const limitesDeUso = () => {
    if (!limites) {
      const usaveis = todos.filter(Boolean).map(defeitosDe).filter((d) => !d.semUso);
      const semJanela = usaveis.reduce((m, d) => Math.min(m, d.semJanela), Infinity);
      const caminho = usaveis.filter((d) => d.semJanela === semJanela).reduce((m, d) => Math.min(m, d.caminho), Infinity);
      limites = { semJanela, caminho };
    }
    return limites;
  };
  const melhorDe = (candidatos, evitar, aceitarRuim) => {
    const lim = limitesDeUso();
    const validos = candidatos.filter(Boolean)
      .map((c, n) => ({ c, n, ...defeitosDe(c) }))
      .filter((x) => !x.semUso && (aceitarRuim || !x.graves) && x.semJanela <= lim.semJanela && x.caminho <= lim.caminho)
      .sort((a, b) => Number(a.graves > 0) - Number(b.graves > 0) || a.semJanela - b.semJanela || a.caminho - b.caminho
        || a.graves - b.graves || a.c.nota - b.c.nota || a.n - b.n);
    for (const { c, n, graves } of validos) {
      if (!c.chaves) {
        const pavs = c.pavs.map((r) => montarPavimento(r, '', cx));
        c.chaves = [chaveDosComodos(pavs), chaveDosComodos(pavs, cx.base.W)];
      }
      // a mesma distribuição espelhada não conta como outra opção (a tela tem o botão Espelhar)
      if (!c.chaves.some((k) => evitar.has(k))) return { ...c, n, ruim: graves > 0, chave: c.chaves[0] };
    }
    return null;
  };

  const casaOuSobrado = ehCasa || sobrado;
  const nomeDoHub = programas[0].comodos.find((c) => c.id === hubDoPavimento(programas[0].comodos, false))?.nome || 'cômodo';
  const familias = casaOuSobrado
    ? [
      { nome: 'Sala na frente', familia: 'faixas', candidatos: gerar('faixas', integrarAB) },
      { nome: 'Sala ao lado', familia: 'colunas', candidatos: gerar('colunas', integrarAB) },
      ...(temCozinha && prefs.cozinhaIntegrada === undefined
        ? [{ nome: 'Cozinha integrada', familia: 'integrada', candidatos: [...gerar('faixas', true), ...gerar('colunas', true)] }]
        : []),
    ]
    : [
      { nome: 'Lado a lado', familia: 'faixas', candidatos: gerar('faixas', false) },
      { nome: 'Um atrás do outro', familia: 'colunas', candidatos: gerar('colunas', false) },
      { nome: `${maiuscula(comArtigo(nomeDoHub))} na frente`, familia: 'fundos', candidatos: gerar('fundos', false) },
    ];
  const todos = familias.flatMap((f) => f.candidatos);
  const escolhidos = [];
  const usadas = new Set();
  const escolher = (aceitarRuim) => {
    for (const f of familias) {
      if (escolhidos.length >= 3 || escolhidos.some((e) => e.familia === f.familia)) continue;
      const melhor = melhorDe(f.candidatos, usadas, aceitarRuim);
      if (!melhor) continue;
      for (const k of melhor.chaves) usadas.add(k);
      escolhidos.push({ ...f, melhor });
    }
    // faltando opção: outra distribuição com o que sobrou de qualquer família
    for (const nome of ['Outra distribuição', 'Mais uma distribuição']) {
      if (escolhidos.length >= 3) break;
      const melhor = melhorDe(todos, usadas, aceitarRuim);
      if (!melhor) break;
      for (const k of melhor.chaves) usadas.add(k);
      escolhidos.push({ nome, familia: nome === 'Outra distribuição' ? 'outra' : 'outra-2', melhor });
    }
  };
  escolher(false);
  if (!escolhidos.length) {
    escolher(true);
    if (escolhidos.length) avisos.push('Com estas medidas, as opções ficaram apertadas: veja os avisos de cada uma.');
  }
  if (escolhidos.length && limitesDeUso().semJanela > 0) {
    // nenhuma arrumação dá janela a todos os cômodos de permanência: o aviso geral diz isso (e o de cada opção não
    // manda escolher outra)
    cx.semJanelaEmTodas = true;
    const divisas = cx.fechados.has('esquerda') && cx.fechados.has('direita');
    avisos.push(divisas
      ? 'Com a casa encostada nas duas divisas, a luz só entra pela frente e pelo fundo: nenhuma arrumação deu janela a todos os quartos, à sala e à cozinha.'
      : 'Com estas medidas, nenhuma arrumação deu janela a todos os quartos, à sala e à cozinha.');
  }
  const opcoes = escolhidos.map((e, i) => montarOpcao(['A', 'B', 'C'][i], e.nome, e.familia, e.melhor, cx));

  if (!opcoes.length) {
    const algum = todos.some(Boolean);
    avisos.push(algum
      ? 'Com estas medidas, algum cômodo ficaria estreito demais para usar: mude as medidas ou os cômodos.'
      : 'Com estas medidas o app não conseguiu desenhar a planta: mude as medidas ou os cômodos.');
  } else if (opcoes.length < 3) {
    const pouco = comodosTodos.length <= 2 ? 'Com poucos cômodos há menos jeitos de arrumar.' : 'Com estas medidas não deu para fazer 3 opções diferentes.';
    avisos.push(`${opcoes.length === 1 ? 'Saiu uma opção' : 'Saíram duas opções'}. ${pouco}`);
  }
  return { opcoes, avisos, preferencias: prefs };
}

// ───────────────────────── espelhar ─────────────────────────

/**
 * A opção espelhada (esquerda ↔ direita). Não altera a entrada.
 * @param {object} opcao
 * @returns {object}
 */
export function espelharOpcao(opcao) {
  const W = opcao.largura;
  const rx = (o) => {
    const x1 = W - o.x2;
    const x2 = W - o.x1;
    return { ...o, x1, x2 };
  };
  const caixa = (c) => ({ ...c, x: W - (c.x + c.largura) });
  const trocaLado = { esquerda: 'direita', direita: 'esquerda' };
  const pavimentos = opcao.pavimentos.map((p) => ({
    ...p,
    comodos: p.comodos.map((c) => {
      const novo = caixa(c);
      if (c.partes) novo.partes = c.partes.map((q) => rx(caixa(q)));
      if (c.bancada) novo.bancada = caixa(c.bancada);
      return novo;
    }),
    paredes: p.paredes.map((w) => ({ ...rx(w), ...(w.lado ? { lado: trocaLado[w.lado] || w.lado } : {}) })),
    portas: p.portas.map((d) => {
      const novo = { ...rx(d), x: W - d.x2 };
      if (d.orientacao === 'h' && d.dobradica) novo.dobradica = d.dobradica === 'inicio' ? 'fim' : 'inicio';
      return novo;
    }),
    janelas: p.janelas.map((j) => ({ ...rx(j), x: W - j.x2 })),
    ...(p.escada ? { escada: espelharEscada(p.escada, W) } : {}),
  }));
  const espelhada = { ...opcao, pavimentos, espelhada: !opcao.espelhada };
  espelhada.assinatura = assinaturaDaOpcao(espelhada);
  return espelhada;
}

function espelharEscada(e, W) {
  const nova = { ...e, x: W - (e.x + e.largura) };
  if (e.forma === 'U' && e.eixo === 'y') nova.primeiroLance = e.primeiroLance === 'a' ? 'b' : 'a';
  if (e.forma === 'U' && e.eixo === 'x') nova.patamarNoFim = !e.patamarNoFim;
  return nova;
}

// ───────────────────────── quantitativos ─────────────────────────

function m2(cm2) {
  return Math.round(cm2 / 100) / 100;
}

function trechosDoComodo(c, paredes) {
  // trechos das bordas do cômodo, cada um com a parede que encosta (externa ou interna) ou sem parede
  const r = { x1: c.x, y1: c.y, x2: c.x + c.largura, y2: c.y + c.comprimento };
  const lista = [];
  const bordas = [
    { o: 'h', fixo: r.y1, a: r.x1, b: r.x2, face: 'y2' },
    { o: 'h', fixo: r.y2, a: r.x1, b: r.x2, face: 'y1' },
    { o: 'v', fixo: r.x1, a: r.y1, b: r.y2, face: 'x2' },
    { o: 'v', fixo: r.x2, a: r.y1, b: r.y2, face: 'x1' },
  ];
  for (const borda of bordas) {
    for (let i = 0; i < paredes.length; i += 1) {
      const p = paredes[i];
      if (p.orientacao !== borda.o || p[borda.face] !== borda.fixo) continue;
      const a = Math.max(borda.a, borda.o === 'h' ? p.x1 : p.y1);
      const b = Math.min(borda.b, borda.o === 'h' ? p.x2 : p.y2);
      if (b > a) lista.push({ parede: i, a, b, externa: p.externa });
    }
  }
  return lista;
}

function areaDasAberturasNoTrecho(p, trecho, ateAltura = Infinity) {
  let total = 0;
  const no = (o) => (o.orientacao === 'h' ? [o.x1, o.x2] : [o.y1, o.y2]);
  for (const d of p.portas) {
    if (d.parede !== trecho.parede) continue;
    const [i, f] = no(d);
    const w = Math.max(0, Math.min(f, trecho.b) - Math.max(i, trecho.a));
    total += w * Math.min(d.altura, ateAltura);
  }
  for (const j of p.janelas) {
    if (j.parede !== trecho.parede) continue;
    const [i, f] = no(j);
    const w = Math.max(0, Math.min(f, trecho.b) - Math.max(i, trecho.a));
    const alto = Math.max(0, Math.min(j.peitoril + j.altura, ateAltura) - j.peitoril);
    total += w * alto;
  }
  return total;
}

/**
 * Quantidades que saem da planta (a área "planta-revisoes" usa para propor quantidades):
 * - paredesExternasMetros e paredesInternasMetros: comprimento das paredes (a externa pelo eixo; somando os andares);
 * - areaDeParedeM2: área de parede vista de dentro dos cômodos (pé-direito × comprimento das bordas de cada cômodo,
 *   sem os vãos de portas e janelas): as duas faces das internas e a face de dentro das externas;
 *   areaDeParedeForaM2: a face de fora das externas, em separado;
 * - pisoPorComodo, revestimentoDeParedePorComodo (cozinha, banheiros, área de serviço e lavabo, até a altura de
 *   referência de dados/plantas.json), portasPorTamanho e janelasPorTamanho.
 * Metros com duas casas; m² com duas casas.
 * @param {object} opcao uma opção de gerarPlantas
 * @param {object} [referencias]
 */
export function quantitativosDaPlanta(opcao, referencias = REFERENCIAS) {
  const ref = referencias?.tipos ? referencias : REFERENCIAS;
  const pe = Number(opcao?.peDireito) > 0 ? opcao.peDireito : ref.peDireito;
  let externas = 0;
  let internas = 0;
  let dentro = 0;
  let fora = 0;
  const piso = [];
  const revestimento = [];
  const portas = new Map();
  const janelas = new Map();
  for (const p of opcao?.pavimentos || []) {
    const W = p.largura;
    const L = p.comprimento;
    for (const w of p.paredes) {
      const c = w.orientacao === 'h' ? w.x2 - w.x1 : w.y2 - w.y1;
      if (w.externa) externas += c;
      else internas += c;
    }
    // face de fora: perímetro de fora × pé-direito, sem as aberturas das paredes externas
    let aberturasFora = 0;
    p.paredes.forEach((w, idx) => {
      if (!w.externa) return;
      const comprimento = w.orientacao === 'h' ? w.x2 - w.x1 : w.y2 - w.y1;
      aberturasFora += areaDasAberturasNoTrecho(p, { parede: idx, a: w.orientacao === 'h' ? w.x1 : w.y1, b: (w.orientacao === 'h' ? w.x1 : w.y1) + comprimento });
    });
    fora += 2 * (W + L) * pe - aberturasFora;
    for (const c of p.comodos) {
      piso.push({ comodo: c.id, nome: c.nome, tipo: c.tipo, pavimento: p.nome, area: c.area });
      const trechos = trechosDoComodo(c, p.paredes);
      for (const t of trechos) dentro += (t.b - t.a) * pe - areaDasAberturasNoTrecho(p, t);
      const tiposComRevestimento = c.integra ? ['cozinha'] : [c.tipo];
      for (const tipo of tiposComRevestimento) {
        const altura = ref.tipos[tipo]?.revestimento;
        if (!altura) continue;
        let base = trechos;
        if (c.integra) {
          const parte = c.partes.find((q) => q.tipo === 'cozinha');
          base = trechos.map((t) => {
            const w = p.paredes[t.parede];
            const [pa, pb] = w.orientacao === 'h' ? [parte.x1, parte.x2] : [parte.y1, parte.y2];
            const naBorda = w.orientacao === 'h' ? (w.y2 === parte.y1 || w.y1 === parte.y2) : (w.x2 === parte.x1 || w.x1 === parte.x2);
            return naBorda ? { ...t, a: Math.max(t.a, pa), b: Math.min(t.b, pb) } : null;
          }).filter((t) => t && t.b > t.a);
        }
        const area = base.reduce((s, t) => s + (t.b - t.a) * Math.min(altura, pe) - areaDasAberturasNoTrecho(p, t, Math.min(altura, pe)), 0);
        revestimento.push({ comodo: c.id, nome: c.nome, tipo, pavimento: p.nome, altura: Math.min(altura, pe), area: m2(area) });
      }
    }
    for (const d of p.portas) {
      if (d.tipo === 'vao') continue;
      const chave = `${d.tipo}:${d.largura}x${d.altura}`;
      const atual = portas.get(chave) || { tipo: d.tipo, largura: d.largura, altura: d.altura, quantidade: 0 };
      atual.quantidade += 1;
      portas.set(chave, atual);
    }
    for (const j of p.janelas) {
      const chave = `${j.largura}x${j.altura}x${j.peitoril}`;
      const atual = janelas.get(chave) || { largura: j.largura, altura: j.altura, peitoril: j.peitoril, quantidade: 0 };
      atual.quantidade += 1;
      janelas.set(chave, atual);
    }
  }
  const ordenar = (a, b) => b.largura - a.largura || b.altura - a.altura || (a.tipo || '').localeCompare(b.tipo || '');
  return {
    peDireito: pe,
    paredesExternasMetros: externas / 100,
    paredesInternasMetros: internas / 100,
    areaDeParedeM2: m2(dentro),
    areaDeParedeForaM2: m2(fora),
    pisoPorComodo: piso,
    revestimentoDeParedePorComodo: revestimento,
    portasPorTamanho: [...portas.values()].sort(ordenar),
    janelasPorTamanho: [...janelas.values()].sort(ordenar),
  };
}
