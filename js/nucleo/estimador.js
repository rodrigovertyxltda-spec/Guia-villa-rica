// Estimador por regras: lê a frase da pessoa, entende o tipo de obra e as medidas e monta
// locais, etapas, itens (material e mão de obra) e a revisão R00 de cada disciplina.
//
// De onde vêm os números: dados/composicoes.json (consumo por unidade de cada serviço) e
// dados/modelos/<tipo>.json (como as medidas viram locais, etapas e quantidades). Os dois são
// EXEMPLO, a revisar por engenheiro. Estimativa não é projeto: tudo nasce "estimado" e, nas
// etapas estruturais, sai só quantidade global para orçamento.
//
// Uso típico (a tela carrega os JSON e passa por parâmetro):
//   const lido = interpretar(frase, modelos);            // tipo, parâmetros e até 2 perguntas
//   const pronto = completar({ ...lido.parametros, ...respostas }, modelo);
//   const obra = estimar(pronto.parametros, { composicoes, modelo, novoId, hoje, obra: idDaObra });
//   // obra.locais, obra.etapas, obra.itens, obra.revisoes: prontos para gravar
// Tipo sem modelo: montarLivre([{ servico, medida, local }], { composicoes, novoId, hoje }).
//
// Regras dos modelos: textos como "perimetro * peDireito * 0.9". Valem números, nomes de
// medidas, + - * /, parênteses, comparações (> < >= <= == !=, que valem 1 ou 0) e as funções
// min, max, teto, inteiro, arred, raiz, abs e se(condição, entao, senao). Medida que não existe vale 0.

import { normalizar, DISCIPLINAS, PADROES } from './modelo.js';
import { ehDia, somarDias } from './datas.js';
import { datasDasEtapas, fimPrevistoDaObra } from './cronograma.js';
import { revisoesIniciais } from './revisoes.js';
import { idDaPresenca } from './folha.js';
import { lerQuantidade } from './dinheiro.js';

/** @typedef {import('./modelo.js').Local} Local */
/** @typedef {import('./modelo.js').Etapa} Etapa */
/** @typedef {import('./modelo.js').Item} Item */
/** @typedef {import('./modelo.js').Revisao} Revisao */

/**
 * @typedef {object} Insumo
 * @property {string} codigo o mesmo código da tabela de preços
 * @property {string} descricao
 * @property {string} unidade
 * @property {'material'|'mao-de-obra'} categoria
 * @property {number} porUnidade consumo por unidade do serviço
 * @property {boolean} [fixo] a quantidade não muda com a medida
 */

/**
 * @typedef {object} Servico
 * @property {string} nome
 * @property {string} disciplina
 * @property {string} unidade unidade da medida do serviço (m², m, un, ponto)
 * @property {string} [oQueMedir] texto curto para o modo livre
 * @property {boolean} cobreInstalacoes
 * @property {boolean} estrutural
 * @property {number} [fase] ordem típica de execução
 * @property {number} diasPorUnidade
 * @property {Insumo[]} insumos
 */

/** @typedef {{exemplo: boolean, servicos: Record<string, Servico>}} Composicoes */

/**
 * @typedef {object} Campo
 * @property {string} campo
 * @property {string} rotulo
 * @property {'numero'|'inteiro'|'sim-nao'} tipo
 * @property {string} [unidade]
 * @property {number|boolean} [padrao]
 * @property {boolean} [obrigatorio]
 * @property {number} [minimo]
 * @property {number} [maximo]
 */

/**
 * @typedef {object} Modelo
 * @property {boolean} exemplo
 * @property {string} tipo
 * @property {string} nome
 * @property {string[]} palavras palavras-chave, sem acento e em minúsculas
 * @property {string[]} [par] quando a frase traz "A por B", para quais campos vão o maior e o menor
 * @property {Campo[]} campos
 * @property {Array<{campo: string, texto: string, dispensa?: string}>} perguntas
 * @property {Record<string, string|number>} [derivados] medidas calculadas, na ordem em que aparecem
 * @property {string|number} [areaDosLocais] área a repartir entre os locais que têm peso
 * @property {Record<string, string|number>} [porLocal] medidas calculadas para cada local
 * @property {Array<{chave: string, nome: string, tipo: string, quantos?: string|number, se?: string|number,
 *   area?: string|number, peso?: number, valores?: Record<string, string|number>}>} locais
 * @property {Array<{servico: string, ordem: number, onde: string[], medida: string|number, se?: string|number}>} etapas
 */

/**
 * @typedef {object} Bases
 * @property {Composicoes} composicoes conteúdo de dados/composicoes.json
 * @property {Modelo} [modelo] o modelo do tipo (ou `modelos`, com todos)
 * @property {Modelo[]|Record<string, Modelo>} [modelos]
 * @property {() => string} novoId
 * @property {string} hoje dia 'AAAA-MM-DD'
 * @property {string|null} [obra] id da obra, gravado em cada documento
 * @property {string} [inicioPrevisto] dia de início; sem ele, vale o dos parâmetros e depois `hoje`
 * @property {string} [agora] instante ISO para a R00; sem ele, usa o meio-dia de `hoje`
 * @property {string|null} [autor] id do membro que pediu a estimativa
 * @property {string} [autorNome]
 * @property {import('./orcamento.js').ContextoDePreco} [contexto] se vier, a R00 traz o valor da disciplina
 */

/**
 * @typedef {object} Estimativa
 * @property {string} tipo tipo do modelo, ou 'livre'
 * @property {string} nome nome do modelo
 * @property {object} parametros parâmetros completos, para gravar em obras.parametros
 * @property {number|null} area área em m², quando o tipo tem
 * @property {string|null} inicioPrevisto
 * @property {string|null} fimPrevisto
 * @property {Local[]} locais
 * @property {Etapa[]} etapas
 * @property {Item[]} itens
 * @property {Revisao[]} revisoes R00 de cada disciplina, aprovada
 * @property {string[]} avisos
 * @property {string[]} ignorados serviços pedidos que não existem nas composições
 */

/** Tipos que têm arquivo em dados/modelos/<tipo>.json. */
export const TIPOS_COM_MODELO = Object.freeze([
  'casa-terrea', 'sobrado', 'reforma-banheiro', 'muro', 'cobertura', 'galpao', 'cerca', 'curral',
]);

/** Marca de todo índice e de todo modelo. */
export const AVISO_EXEMPLO = 'exemplo, a revisar por engenheiro';
/** Aviso fixo das etapas estruturais. */
export const AVISO_ESTRUTURAL = 'precisa de projeto e de responsável técnico';
/** Local que recebe o que vale para a obra inteira. */
export const LOCAL_GERAL = 'Toda a obra';
/** Quantas perguntas o app faz, no máximo, depois da frase. */
export const MAXIMO_DE_PERGUNTAS = 2;
/** Padrão de acabamento quando a pessoa não diz. */
export const PADRAO_INICIAL = 'medio';

const LIMITE_DA_FRASE = 400;
const LIMITE_DE_LOCAIS = 60;
const LIMITE_DE_ETAPAS = 600;

// ───────────────────────── regras (contas dos modelos) ─────────────────────────

const FUNCOES = {
  min: (...v) => Math.min(...v),
  max: (...v) => Math.max(...v),
  teto: (v) => Math.ceil(v - 1e-9),
  inteiro: (v) => Math.floor(v + 1e-9),
  arred: (v) => Math.round(v),
  raiz: (v) => (v > 0 ? Math.sqrt(v) : 0),
  abs: (v) => Math.abs(v),
  se: (condicao, entao, senao) => (condicao ? entao : senao),
};

const PEDACO = /\s*(\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|>=|<=|==|!=|[-+*/(),<>])/y;

function numeroDe(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  if (typeof valor === 'string' && valor.trim() !== '') {
    const lido = Number(valor.trim().replace(',', '.'));
    return Number.isFinite(lido) ? lido : 0;
  }
  return 0;
}

function pedacos(regra) {
  const lista = [];
  PEDACO.lastIndex = 0;
  let posicao = 0;
  while (posicao < regra.length) {
    PEDACO.lastIndex = posicao;
    const achado = PEDACO.exec(regra);
    if (!achado) {
      if (regra.slice(posicao).trim() === '') break;
      throw new Error(`regra inválida: "${regra}"`);
    }
    lista.push(achado[1]);
    posicao = PEDACO.lastIndex;
  }
  return lista;
}

/**
 * Faz a conta de uma regra de modelo. Não usa eval: lê só números, nomes de medidas,
 * operações e as funções da lista. Resultado que não é número vira 0.
 * @param {string|number|boolean|null|undefined} regra
 * @param {Record<string, unknown>} [variaveis] medidas conhecidas
 * @returns {number}
 * @throws {Error} quando o texto da regra não dá para ler
 */
export function calcular(regra, variaveis = {}) {
  if (typeof regra === 'number' || typeof regra === 'boolean') return numeroDe(regra);
  if (regra === null || regra === undefined) return 0;
  const texto = String(regra);
  const lista = pedacos(texto);
  if (!lista.length) return 0;
  let i = 0;
  const erro = () => new Error(`regra inválida: "${texto}"`);
  const ver = () => lista[i];
  const comer = (esperado) => {
    if (lista[i] !== esperado) throw erro();
    i += 1;
  };

  function fator() {
    const atual = lista[i];
    if (atual === undefined) throw erro();
    i += 1;
    if (atual === '-') return -fator();
    if (atual === '(') {
      const valor = comparacao();
      comer(')');
      return valor;
    }
    if (/^\d/.test(atual)) return Number(atual);
    if (!/^[A-Za-z_]/.test(atual)) throw erro();
    if (ver() === '(') {
      if (!Object.hasOwn(FUNCOES, atual)) throw new Error(`regra inválida: função "${atual}" não existe em "${texto}"`);
      comer('(');
      const argumentos = [];
      if (ver() !== ')') {
        argumentos.push(comparacao());
        while (ver() === ',') {
          i += 1;
          argumentos.push(comparacao());
        }
      }
      comer(')');
      const valor = FUNCOES[atual](...argumentos);
      return Number.isFinite(valor) ? valor : 0;
    }
    return Object.hasOwn(variaveis, atual) ? numeroDe(variaveis[atual]) : 0;
  }

  function termo() {
    let valor = fator();
    while (ver() === '*' || ver() === '/') {
      const sinal = lista[i];
      i += 1;
      const outro = fator();
      if (sinal === '*') valor *= outro;
      else valor = outro === 0 ? 0 : valor / outro;
    }
    return valor;
  }

  function soma() {
    let valor = termo();
    while (ver() === '+' || ver() === '-') {
      const sinal = lista[i];
      i += 1;
      const outro = termo();
      valor = sinal === '+' ? valor + outro : valor - outro;
    }
    return valor;
  }

  function comparacao() {
    const esquerda = soma();
    const sinal = ver();
    if (!['>', '<', '>=', '<=', '==', '!='].includes(sinal)) return esquerda;
    i += 1;
    const direita = soma();
    const diferenca = esquerda - direita;
    const igual = Math.abs(diferenca) < 1e-9;
    switch (sinal) {
      case '>': return !igual && diferenca > 0 ? 1 : 0;
      case '<': return !igual && diferenca < 0 ? 1 : 0;
      case '>=': return igual || diferenca > 0 ? 1 : 0;
      case '<=': return igual || diferenca < 0 ? 1 : 0;
      case '==': return igual ? 1 : 0;
      default: return igual ? 0 : 1;
    }
  }

  const resultado = comparacao();
  if (i < lista.length) throw erro();
  return Number.isFinite(resultado) ? resultado : 0;
}

// ───────────────────────── regra 9: estrutura sem detalhe de projeto ─────────────────────────

const TERMOS_DE_PROJETO = [
  [/\bbitolas?\b/, 'bitola'],
  [/\bsec(?:ao|oes)\b/, 'seção'],
  [/\bespacamentos?\b/, 'espaçamento'],
  [/\bprofundidades?\b/, 'profundidade'],
  [/\bperfi(?:l|s)\b/, 'perfil'],
  [/\btracos?\b/, 'traço'],
  [/\d\s*(?:mm|cm|pol)\b/, 'medida de peça'],
  [/\d\s*x\s*\d/, 'medida de peça'],
  [/\d\s*:\s*\d/, 'traço'],
  [/\bfck\b|\bmpa\b|\bca-?\d/, 'classe de material'],
  [/ø|\bdiametros?\b/, 'bitola'],
  [/\ba cada\b/, 'espaçamento'],
];

/** Unidades aceitas para material de etapa estrutural: só quantidade global. */
export const UNIDADES_GLOBAIS = Object.freeze(['m³', 'kg', 'm²', 'L']);

/**
 * Diz se um texto traz detalhe que só um projeto pode dar (bitola, seção, espaçamento,
 * profundidade, perfil, traço, medida de peça). Devolve o nome do detalhe, ou null.
 * @param {unknown} texto
 * @returns {string|null}
 */
export function detalheDeProjeto(texto) {
  const limpo = normalizar(texto);
  if (!limpo) return null;
  for (const [padrao, nome] of TERMOS_DE_PROJETO) if (padrao.test(limpo)) return nome;
  return null;
}

/**
 * Insumo que pode aparecer em etapa estrutural: sem detalhe de projeto e, se for material,
 * em unidade global (m³, kg, m², L).
 * @param {Insumo} insumo
 * @returns {boolean}
 */
export function insumoGlobal(insumo) {
  if (!insumo) return false;
  if (detalheDeProjeto(insumo.descricao) || detalheDeProjeto(insumo.codigo)) return false;
  if (insumo.categoria === 'mao-de-obra') return insumo.unidade === 'dia';
  return UNIDADES_GLOBAIS.includes(insumo.unidade);
}

// ───────────────────────── quantidades ─────────────────────────

function passoDaUnidade(unidade) {
  if (unidade === 'dia') return 0.5;
  if (unidade === 'm³' || unidade === 'm²') return 0.1;
  return 1;
}

/**
 * Arredonda a quantidade para cima, do jeito que se compra: saco, peça, metro, quilo e litro
 * inteiros; m² e m³ com uma casa; dia de trabalho de meio em meio.
 * @param {number} valor
 * @param {string} unidade
 * @returns {number}
 */
export function arredondarQuantidade(valor, unidade) {
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) return 0;
  const passo = passoDaUnidade(unidade);
  return Number((Math.ceil(numero / passo - 1e-6) * passo).toFixed(2));
}

/**
 * Quantidade de um insumo para uma medida do serviço.
 * @param {Insumo} insumo
 * @param {number} medida
 * @returns {number}
 */
export function quantidadeDoInsumo(insumo, medida) {
  const quanto = Number(medida);
  const indice = Number(insumo?.porUnidade);
  if (!Number.isFinite(quanto) || quanto <= 0 || !Number.isFinite(indice) || indice <= 0) return 0;
  return arredondarQuantidade(insumo.fixo ? indice : indice * quanto, insumo.unidade);
}

/**
 * Duração da etapa em dias corridos, com uma equipe: no mínimo 1 dia.
 * @param {Servico} servico
 * @param {number} medida
 * @returns {number}
 */
export function duracaoDaEtapa(servico, medida) {
  const dias = Number(servico?.diasPorUnidade) * Number(medida);
  return Number.isFinite(dias) && dias > 1 ? Math.ceil(dias - 1e-6) : 1;
}

// ───────────────────────── tipos e palavras ─────────────────────────

/**
 * Resumo de cada tipo com modelo: palavras-chave, medidas sem as quais não dá para estimar,
 * perguntas e para onde vão os "metros" ditos sem "quadrados". É a mesma informação que está em
 * dados/modelos/<tipo>.json (um teste confere), para `interpretar(frase)` funcionar sem os arquivos.
 */
export const RESUMO_DOS_TIPOS = Object.freeze([
  {
    tipo: 'casa-terrea',
    nome: 'Casa térrea',
    palavras: ['casa terrea', 'casa', 'residencia', 'moradia', 'edicula', 'chale', 'kitnet'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área construída, em m²?' },
      { campo: 'quartos', texto: 'Quantos quartos?' },
    ],
  },
  {
    tipo: 'sobrado',
    nome: 'Sobrado',
    palavras: ['sobrado', 'casa de 2 andares', 'casa de 2 pavimentos', 'casa com 2 andares', 'casa com 2 pavimentos'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área construída, somando os andares, em m²?' },
      { campo: 'quartos', texto: 'Quantos quartos?' },
    ],
  },
  {
    tipo: 'reforma-banheiro',
    nome: 'Reforma de banheiro',
    palavras: [
      'reforma de banheiro', 'reforma do banheiro', 'reforma no banheiro', 'reforma banheiro', 'reforma de um banheiro',
      'reformar o banheiro', 'reformar banheiro', 'reformar um banheiro', 'reformar meu banheiro', 'banheiro',
    ],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [{ campo: 'area', texto: 'Qual é a área do banheiro, em m²?' }],
  },
  {
    tipo: 'muro',
    nome: 'Muro',
    palavras: ['muro', 'mureta', 'murada'],
    obrigatorios: ['comprimento'],
    par: ['comprimento', 'altura'],
    perguntas: [
      { campo: 'comprimento', texto: 'Quantos metros de muro?' },
      { campo: 'altura', texto: 'Qual é a altura do muro, em metros?' },
    ],
  },
  {
    tipo: 'cobertura',
    nome: 'Cobertura (telhado)',
    palavras: ['telhado', 'cobertura', 'troca de telhado', 'trocar o telhado', 'trocar telhado', 'reforma do telhado', 'reforma de telhado'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [{ campo: 'area', texto: 'Qual é a área do telhado, em m²?' }],
  },
  {
    tipo: 'galpao',
    nome: 'Galpão',
    palavras: ['galpao', 'barracao', 'armazem'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura do galpão, em metros?', dispensa: 'area' },
      { campo: 'comprimento', texto: 'Qual é o comprimento do galpão, em metros?', dispensa: 'area' },
    ],
  },
  {
    tipo: 'cerca',
    nome: 'Cerca',
    palavras: ['cerca', 'cercado', 'cercamento'],
    obrigatorios: ['comprimento'],
    perguntas: [
      { campo: 'comprimento', texto: 'Quantos metros de cerca?' },
      { campo: 'fios', texto: 'Quantos fios de arame?', dispensa: 'reguas' },
    ],
  },
  {
    tipo: 'curral',
    nome: 'Curral',
    palavras: ['curral', 'mangueiro'],
    obrigatorios: ['area'],
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura do curral, em metros?', dispensa: 'area' },
      { campo: 'comprimento', texto: 'Qual é o comprimento do curral, em metros?', dispensa: 'area' },
    ],
  },
]);

/**
 * Tipos que a pessoa pode citar e que não têm modelo: vão para o modo livre.
 * `servicos` são sugestões de serviço para começar a lista do modo livre.
 * `comPalavra`: a palavra sozinha não tem modelo, mas junto de uma dessas outras é um tipo que tem
 * ("reforma" com "banheiro" é a reforma de banheiro).
 */
export const TIPOS_SEM_MODELO = Object.freeze([
  { nome: 'muro de arrimo', palavras: ['muro de arrimo', 'arrimo', 'muro de contencao', 'contencao'], servicos: ['arrimo'] },
  { nome: 'piscina', palavras: ['piscina'], servicos: ['piscina'] },
  { nome: 'prédio', palavras: ['predio', 'edificio'], servicos: [] },
  { nome: 'ampliação', palavras: ['ampliacao', 'ampliar', 'puxadinho'], servicos: [] },
  { nome: 'reforma', palavras: ['reforma', 'reformar'], servicos: [], comPalavra: { tipo: 'reforma-banheiro', palavras: ['banheiro', 'lavabo', 'wc'] } },
]);

/** Rótulos dos campos que valem para todo tipo. */
const CAMPO_PADRAO = { campo: 'padrao', rotulo: 'Padrão de acabamento', tipo: 'opcao', opcoes: PADROES, padrao: PADRAO_INICIAL };

function listaDeModelos(modelos) {
  if (!modelos) return [];
  const lista = Array.isArray(modelos) ? modelos : Object.values(modelos);
  return lista.filter((m) => m && typeof m.tipo === 'string');
}

/**
 * O resumo de um modelo carregado, no mesmo formato de RESUMO_DOS_TIPOS.
 * @param {Modelo} modelo
 */
export function resumoDoModelo(modelo) {
  return {
    tipo: modelo.tipo,
    nome: modelo.nome,
    palavras: [...(modelo.palavras || [])],
    obrigatorios: (modelo.campos || []).filter((c) => c.obrigatorio).map((c) => c.campo),
    ...(modelo.metrosSoltos ? { metrosSoltos: modelo.metrosSoltos } : {}),
    ...(modelo.par ? { par: [...modelo.par] } : {}),
    perguntas: (modelo.perguntas || []).map((p) => ({ ...p })),
  };
}

function resumos(modelos) {
  const lista = listaDeModelos(modelos);
  return lista.length ? lista.map(resumoDoModelo) : RESUMO_DOS_TIPOS;
}

function ehLetraOuDigito(caractere) {
  return caractere !== undefined && /[a-z0-9]/.test(caractere);
}

// Posições em que a palavra aparece inteira no texto (aceita um "s" de plural no fim).
function posicoesDaPalavra(texto, palavra) {
  const achadas = [];
  let de = 0;
  while (de <= texto.length) {
    const i = texto.indexOf(palavra, de);
    if (i < 0) break;
    let fim = i + palavra.length;
    if (texto[fim] === 's' && !ehLetraOuDigito(texto[fim + 1])) fim += 1;
    if (!ehLetraOuDigito(texto[i - 1]) && !ehLetraOuDigito(texto[fim])) achadas.push(i);
    de = i + 1;
  }
  return achadas;
}

// "2 banheiros", "1 cerca": palavra contada é parte da obra, não o tipo dela.
function ehContada(texto, posicao) {
  return /\d\s*$/.test(texto.slice(0, posicao));
}

function acharTipo(texto, modelos) {
  let melhor = null;
  const lista = resumos(modelos);
  const comModelo = new Set();
  const tentar = (palavra, dono) => {
    // A palavra passa pelo mesmo preparo da frase: "reforma de um banheiro" é lida como "reforma de 1 banheiro".
    const chave = prepararFrase(palavra);
    if (!chave) return;
    for (const posicao of posicoesDaPalavra(texto, chave)) {
      if (ehContada(texto, posicao)) continue;
      if (dono.resumo) comModelo.add(dono.resumo.tipo);
      if (!melhor || posicao < melhor.posicao || (posicao === melhor.posicao && chave.length > melhor.tamanho)) {
        melhor = { posicao, tamanho: chave.length, ...dono };
      }
    }
  };
  for (const resumo of lista) for (const palavra of resumo.palavras || []) tentar(palavra, { resumo, semModelo: null });
  for (const outro of TIPOS_SEM_MODELO) for (const palavra of outro.palavras) tentar(palavra, { resumo: null, semModelo: outro });

  // "reforma de 2 banheiros", "quero reformar o lavabo": a palavra que veio primeiro não tem modelo, mas a frase
  // fala da parte que tem. Só não vale quando a frase cita outro tipo de obra ("reforma da casa com 2 banheiros").
  const junto = melhor?.semModelo?.comPalavra;
  if (junto) {
    const doTipo = lista.find((r) => r.tipo === junto.tipo);
    const citaOutro = [...comModelo].some((tipo) => tipo !== junto.tipo);
    const temAPalavra = junto.palavras.some((palavra) => posicoesDaPalavra(texto, prepararFrase(palavra)).length > 0);
    if (doTipo && !citaOutro && temAPalavra) {
      return { ...melhor, resumo: doTipo, semModelo: null, usadas: [...melhor.semModelo.palavras, ...junto.palavras] };
    }
  }
  return melhor;
}

// ───────────────────────── o que sobrou da frase ─────────────────────────

/** Quantos trechos não entendidos a leitura devolve, no máximo. */
export const MAXIMO_DE_SOBRAS = 5;
const TAMANHO_DA_SOBRA = 60;

// Palavras que não dizem nada sobre a obra: fecham o trecho que estava sendo juntado.
const PALAVRAS_VAZIAS = new Set((
  'a o as os um uma uns umas e ou que se ao aos pelo pela mais menos muito bem ja so tambem tem ter tendo sendo ser sera '
  + 'vai vou vamos quero queria gostaria preciso precisa precisamos fazer construir erguer levantar montar colocar '
  + 'obra construcao meu minha meus minhas nosso nossa eu voce la aqui ali este esta esse essa isso '
  + 'total tamanho medida medidas medindo mede area largura comprimento altura metragem cada tipo padrao acabamento '
  + 'm m2 km x aproximadamente quase novo nova simples como quanto quantos qual '
  + 'orcamento orcar estimativa estimar custo custa calcular preco valor material materiais lista '
  + 'sitio fazenda chacara terreno lote quintal fundo fundos frente lado lados rua cidade bairro'
).split(' '));
// Ligações que ficam no meio do trecho ("garagem para 2 carros"), mas nunca no começo nem no fim.
const LIGACOES = new Set('de da do das dos para pra com sem em no na nos nas por'.split(' '));

// O texto pronto para entrar em uma expressão regular, valendo letra por letra.
function paraExpressao(texto) {
  return texto.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
}

// "portões" e "portão", "telhas" e "telha" contam como a mesma palavra.
function raiz(palavra) {
  if (palavra.length > 4 && palavra.endsWith('oes')) return `${palavra.slice(0, -3)}ao`;
  if (palavra.length > 3 && palavra.endsWith('s')) return palavra.slice(0, -1);
  return palavra;
}

function palavrasDoTexto(texto) {
  return (normalizar(String(texto ?? '').replace(/\{[^}]*\}/g, ' ')).match(/[a-z]{3,}/g) || []).map(raiz);
}

// Serviços que as etapas de um modelo usam.
function servicosDoModelo(modelo) {
  return (modelo?.etapas || []).map((etapa) => etapa?.servico).filter((chave) => typeof chave === 'string');
}

// Palavras que o tipo escolhido já cobre: as dele, os rótulos dos campos, os locais e os serviços das etapas.
function vocabularioDoTipo(resumo, modelo, composicoes) {
  const conhecidas = new Set();
  const juntar = (texto) => palavrasDoTexto(texto).forEach((palavra) => conhecidas.add(palavra));
  for (const palavra of resumo?.palavras || []) juntar(palavra);
  for (const campo of modelo?.campos || []) juntar(campo.rotulo);
  for (const local of modelo?.locais || []) juntar(local.nome);
  for (const chave of servicosDoModelo(modelo)) {
    juntar(chave.replace(/-/g, ' '));
    if (composicoes?.servicos && Object.hasOwn(composicoes.servicos, chave)) juntar(composicoes.servicos[chave].nome);
  }
  return conhecidas;
}

// Serviços conhecidos que a palavra pode querer dizer: "laje" é o serviço laje, "muro" são os serviços do muro.
function servicosDaPalavra(palavra, universo) {
  const alvo = raiz(palavra);
  const achados = [];
  for (const outro of TIPOS_SEM_MODELO) {
    if (outro.palavras.some((p) => raiz(normalizar(p)) === alvo)) achados.push(...outro.servicos);
  }
  for (const chave of universo) {
    if (raiz(chave) === alvo || raiz(chave.split('-')[0]) === alvo) achados.push(chave);
  }
  return achados;
}

/**
 * Trechos da frase que nenhuma regra usou, já sem as palavras de ligação.
 * @param {string} texto a frase preparada, com " ; " no lugar do que as regras leram
 * @param {(palavra: string) => boolean} conhece palavras que o tipo escolhido já cobre
 * @returns {string[]} trechos em texto preparado (sem acento)
 */
function sobrasDaFrase(texto, conhece) {
  const trechos = [];
  let atual = [];
  let espera = [];
  const fechar = () => {
    if (atual.length) trechos.push(atual.join(' '));
    atual = [];
    espera = [];
  };
  for (const parte of texto.match(/[a-z0-9]+(?:\.\d+)?|[^\sa-z0-9]/g) || []) {
    if (/^\d/.test(parte) && !/[a-z]/.test(parte)) {
      espera.push(parte);
    } else if (!/^[a-z0-9]/.test(parte) || parte.length < 2 || PALAVRAS_VAZIAS.has(parte)) {
      fechar();
    } else if (LIGACOES.has(parte)) {
      if (atual.length) espera.push(parte);
      else espera = [];
    } else if (conhece(parte)) {
      fechar();
    } else {
      // número e ligação entram só quando vem outra palavra depois: "garagem para 2 carros"
      const comeco = atual.length ? espera : espera.filter((p) => /^\d/.test(p)).slice(-1);
      atual.push(...comeco, parte);
      espera = [];
    }
  }
  fechar();
  return trechos;
}

// ───────────────────────── leitura da frase ─────────────────────────

const POR_EXTENSO = {
  dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
};
const CONTAVEIS = 'quartos?|dormitorios?|suites?|banheiros?|lavabos?|pavimentos?|andar(?:es)?|reguas?|tabuas?|fios?|arames?|porteiras?|aguas?|cochos?|bretes?';
const N = '(\\d+(?:\\.\\d+)?)';

/**
 * Texto da frase pronto para as regras: sem acento, em minúsculas, "m²" e "metros quadrados"
 * como "m2", "metros" como "m", vírgula decimal como ponto e números por extenso como dígitos.
 * @param {unknown} frase
 * @returns {string}
 */
export function prepararFrase(frase) {
  let texto = normalizar(frase);
  texto = texto.replace(/²/g, '2').replace(/\^\s*2/g, '2').replace(/×/g, 'x');
  texto = texto.replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2');
  texto = texto.replace(/(\d),(\d)/g, '$1.$2');
  texto = texto.replace(/\bmetros? quadrados?\b/g, 'm2').replace(/\b(?:mts?|m)2\b/g, 'm2').replace(/(\d)(?:mts?|m)2\b/g, '$1 m2');
  texto = texto.replace(/\b(?:metros?|mts?)\b/g, 'm').replace(/\bquilometros?\b/g, 'km');
  texto = texto.replace(/\b(dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\b/g, (palavra) => String(POR_EXTENSO[palavra]));
  texto = texto.replace(new RegExp(`\\b(?:um|uma)\\s+(?=(?:${CONTAVEIS})\\b)`, 'g'), '1 ');
  return texto;
}

function nomeSugerido(resumo, p) {
  if (!resumo) return '';
  const numero = (valor) => String(Number(Number(valor).toFixed(2))).replace('.', ',');
  const porLados = (resumo.perguntas || []).some((pergunta) => pergunta.campo === 'largura');
  if (porLados && p.largura && p.comprimento) return `${resumo.nome} de ${numero(p.largura)} × ${numero(p.comprimento)} m`;
  if (p.area) return `${resumo.nome} de ${numero(p.area)} m²`;
  if (p.comprimento) return `${resumo.nome} de ${numero(p.comprimento)} m`;
  return resumo.nome;
}

/**
 * Lê a frase da pessoa por regras e devolve o que entendeu e o que falta perguntar.
 * Entende: palavras-chave do tipo; números seguidos de m², de "por" ou de "x"; metros;
 * altura; quartos, suítes, banheiros e andares; réguas, fios e porteiras; cocho e brete;
 * águas do telhado; padrão econômico, médio ou alto.
 * @param {string} frase
 * @param {Modelo[]|Record<string, Modelo>} [modelos] os modelos carregados; sem eles, usa o resumo fixo
 * @param {Composicoes} [composicoes] as composições; com elas, os nomes dos serviços do modelo contam como entendidos
 * @returns {{
 *   frase: string,
 *   tipo: string|null,
 *   nomeDoTipo: string,
 *   modoLivre: boolean,
 *   citado: string|null,
 *   servicosSugeridos: string[],
 *   entendido: Record<string, number|string|boolean>,
 *   parametros: Record<string, number|string|boolean>,
 *   presumido: string[],
 *   faltou: string[],
 *   naoEntendido: string[],
 *   perguntas: Array<{campo: string, texto: string, tipo: string, unidade?: string, opcoes?: Array<{valor: string, rotulo: string}>, sugestao?: number|string|boolean, trechos?: string[], servicos?: string[]}>,
 *   nomeSugerido: string
 * }}
 *   tipo: tipo com modelo, ou null. modoLivre: a pessoa citou um tipo sem modelo.
 *   entendido: só o que a frase disse. parametros: o entendido mais os valores iniciais do modelo.
 *   presumido: campos que vieram do valor inicial. faltou: medidas sem as quais não dá para estimar.
 *   naoEntendido: trechos da frase que não entraram na estimativa (no máximo MAXIMO_DE_SOBRAS), como a pessoa
 *   escreveu. É texto de fora: a tela escapa antes de mostrar. Sem os modelos carregados fica vazio quando o
 *   tipo foi achado, porque só o arquivo do modelo diz o que o tipo cobre.
 *   servicosSugeridos: serviços do tipo sem modelo e os que os trechos não entendidos parecem pedir.
 *   perguntas: no máximo duas. Quando sobrou trecho não entendido e o tipo tem modelo, a última é
 *   { campo: 'naoEntendido', trechos, servicos }.
 */
export function interpretar(frase, modelos, composicoes) {
  const original = String(frase ?? '').trim().slice(0, LIMITE_DA_FRASE);
  const estado = { texto: prepararFrase(original) };
  const inteira = estado.texto;
  const entendido = {};

  // Cada leitura tira da frase o trecho que usou, para o mesmo número não valer duas vezes.
  const tirar = (padrao, aoAchar) => {
    const achado = padrao.exec(estado.texto);
    if (!achado) return false;
    aoAchar(achado);
    estado.texto = `${estado.texto.slice(0, achado.index)} ; ${estado.texto.slice(achado.index + achado[0].length)}`;
    return true;
  };
  const numero = (texto) => Number(texto);
  // Tira da frase, sem ler nada, o que já foi usado de outro jeito (para não sobrar como "não entendi").
  const descartar = (padrao) => {
    estado.texto = estado.texto.replace(padrao, ' ; ');
  };

  const achado = acharTipo(inteira, modelos);
  let resumo = achado?.resumo ?? null;
  const semModelo = achado?.semModelo ?? null;

  // cocho e brete (partes do curral), com a medida que vem junto
  if (/\bcochos?\b/.test(estado.texto)) {
    entendido.cocho = true;
    if (/\bcochos?\b[^,.;]*\bcobert/.test(estado.texto) || /\bcobert\w*\b[^,.;]*\bcochos?\b/.test(estado.texto)) entendido.cochoCoberto = true;
    const comMedida = tirar(new RegExp(`\\bcochos?\\b(?:\\s+(?:coberto|com cobertura|de madeira|de concreto))*(?:\\s+(?:de|com))?\\s+${N}\\s*m\\b(?!2)`), (m) => {
      entendido.cochoComprimento = numero(m[1]);
    });
    if (!comMedida) {
      tirar(new RegExp(`${N}\\s*m\\s+de\\s+cochos?\\b(?:\\s+coberto)?`), (m) => {
        entendido.cochoComprimento = numero(m[1]);
      }) || tirar(/\bcochos?\b(?:\s+coberto)?/, () => {});
    }
  }
  if (/\bbretes?\b|\btronco de contencao\b/.test(estado.texto)) {
    entendido.brete = true;
    tirar(new RegExp(`\\bbretes?\\b(?:\\s+(?:de|com))?\\s+${N}\\s*m\\b(?!2)`), (m) => {
      entendido.breteComprimento = numero(m[1]);
    }) || tirar(/\bbretes?\b/, () => {});
  }

  // altura e pé-direito
  tirar(new RegExp(`\\bpe[- ]direito(?:\\s+de)?\\s+${N}(?:\\s*m\\b)?`), (m) => {
    entendido.peDireito = numero(m[1]);
  });
  tirar(new RegExp(`${N}(?:\\s*m)?\\s+de\\s+alt(?:ura)?\\b`), (m) => {
    entendido.altura = numero(m[1]);
  }) || tirar(new RegExp(`\\baltura(?:\\s+de)?\\s+${N}(?:\\s*m\\b)?`), (m) => {
    entendido.altura = numero(m[1]);
  });

  tirar(new RegExp(`${N}(?:\\s*m)?\\s+de\\s+(?:largura|frente)\\b`), (m) => {
    entendido.largura = numero(m[1]);
  });
  tirar(new RegExp(`${N}(?:\\s*m)?\\s+de\\s+(?:comprimento|fundos?|extensao)\\b`), (m) => {
    entendido.comprimento = numero(m[1]);
  });

  // área e medidas "A por B" ou "A x B"
  tirar(new RegExp(`${N}\\s*m2\\b`), (m) => {
    entendido.area = numero(m[1]);
  });
  let par = null;
  tirar(new RegExp(`${N}\\s*m?\\s*(?:\\bpor\\b|x)\\s*${N}(?:\\s*m?\\s*(?:\\bpor\\b|x)\\s*${N})?(?:\\s*m\\b)?`), (m) => {
    par = [numero(m[1]), numero(m[2])];
    if (m[3] !== undefined && entendido.altura === undefined) entendido.altura = numero(m[3]);
  });

  // contagens
  // `somar`: junta todas as vezes em que aparece ("1 banheiro e 1 lavabo" são 2). Sem somar, vale a primeira.
  const contados = [];
  const contar = (nomes, campo, somar = false) => {
    const padrao = new RegExp(`(\\d+)\\s*(?:${nomes})\\b`);
    const ler = () => tirar(padrao, (m) => {
      entendido[campo] = (somar ? Number(entendido[campo]) || 0 : 0) + Number(m[1]);
      contados.push({ campo, texto: m[0] });
    });
    if (ler() && somar) while (ler());
  };
  contar('quartos?|dormitorios?', 'quartos');
  // "2 quartos e 1 suíte" são 3 quartos; "3 quartos sendo 1 suíte" continuam 3. Cada suíte tem banheiro.
  const suiteDentro = /\bsendo\s+\d+\s*suites?\b/.test(estado.texto);
  tirar(/(\d+)\s*suites?\b/, (m) => {
    if (!suiteDentro || entendido.quartos === undefined) entendido.quartos = (Number(entendido.quartos) || 0) + Number(m[1]);
    entendido.banheiros = (Number(entendido.banheiros) || 0) + Number(m[1]);
  });
  contar('banheiros?|lavabos?|wc', 'banheiros', true);
  contar('pavimentos?|andar(?:es)?', 'pavimentos');
  contar('reguas?|tabuas?', 'reguas');
  contar('fios?|arames?', 'fios');
  contar('porteiras?', 'porteiras');
  contar('aguas?', 'aguas');
  if (entendido.porteiras === undefined && /\bporteiras?\b/.test(estado.texto) && resumo?.tipo === 'cerca') entendido.porteiras = 1;

  // metros soltos: o primeiro é o comprimento; em muro, o segundo é a altura
  const soltos = [];
  while (soltos.length < 3 && tirar(new RegExp(`${N}\\s*(km|m)\\b`), (m) => {
    soltos.push(numero(m[1]) * (m[2] === 'km' ? 1000 : 1));
  }));

  // padrão de acabamento
  const padroes = [
    [/\bpadrao\s+(?:de\s+acabamento\s+)?(?:economico|simples|popular|baixo)\b|\b(?:baixo|simples)\s+padrao\b|\beconomic[oa]\b|\bpopular\b/, 'economico'],
    [/\bpadrao\s+(?:de\s+acabamento\s+)?(?:alto|luxo|fino)\b|\balto\s+padrao\b|\bde\s+luxo\b/, 'alto'],
    [/\bpadrao\s+(?:de\s+acabamento\s+)?(?:medio|normal)\b|\bmedio\s+padrao\b/, 'medio'],
  ];
  for (const [padrao, valor] of padroes) {
    if (padrao.test(inteira)) {
      entendido.padrao = valor;
      break;
    }
  }
  for (const [padrao] of padroes) descartar(new RegExp(padrao.source, 'g'));

  // palavras soltas
  if (/\bfarpad[oa]s?\b/.test(inteira)) entendido.farpado = true;
  if (/\beucaliptos?\b/.test(inteira)) entendido.material = 'eucalipto';
  if (/\b(?:troca|trocar|substituir|refazer|reforma|reformar)\b/.test(inteira) && resumo?.tipo === 'cobertura') entendido.troca = true;
  if (entendido.pavimentos === undefined && /\bterre[ao]\b/.test(inteira)) entendido.pavimentos = 1;

  // casa com mais de um andar é sobrado
  if (resumo?.tipo === 'casa-terrea' && Number(entendido.pavimentos) >= 2) {
    resumo = resumos(modelos).find((r) => r.tipo === 'sobrado') ?? resumo;
  }
  if (resumo?.tipo === 'casa-terrea') delete entendido.pavimentos;

  // encaixa o par de medidas e os metros soltos nos campos do tipo
  if (par) {
    if (resumo?.par) {
      entendido[resumo.par[0]] = Math.max(par[0], par[1]);
      if (entendido[resumo.par[1]] === undefined) entendido[resumo.par[1]] = Math.min(par[0], par[1]);
    } else {
      [entendido.largura, entendido.comprimento] = par;
      if (entendido.area === undefined) entendido.area = Number((par[0] * par[1]).toFixed(2));
    }
  }
  if (soltos.length && !par) {
    // "casa de 80 metros": em tipo medido por área, metro dito sozinho é a área
    if (resumo?.metrosSoltos === 'area' && entendido.area === undefined && entendido.largura === undefined && entendido.comprimento === undefined) {
      entendido.area = soltos.shift();
    } else if (entendido.comprimento === undefined) entendido.comprimento = soltos.shift();
  }
  if (soltos.length && resumo?.tipo === 'muro' && entendido.altura === undefined) entendido.altura = soltos.shift();
  if (entendido.area === undefined && entendido.largura > 0 && entendido.comprimento > 0 && !resumo?.par) {
    entendido.area = Number((entendido.largura * entendido.comprimento).toFixed(2));
  }

  const modelo = listaDeModelos(modelos).find((m) => m.tipo === resumo?.tipo) ?? null;
  const base = { ...entendido, ...(resumo ? { tipo: resumo.tipo } : {}) };
  const completo = modelo ? completar(base, modelo) : { parametros: { ...base, padrao: entendido.padrao ?? PADRAO_INICIAL }, faltou: [], presumido: entendido.padrao ? [] : ['padrao'] };

  // ── o que sobrou: nada some em silêncio ──
  // Contagem lida que o modelo escolhido não usa ("casa com telhado de 2 águas") também não entrou na estimativa.
  const semUso = [];
  if (modelo) {
    const campos = new Set((modelo.campos || []).map((c) => c.campo));
    for (const contado of contados) {
      if (campos.has(contado.campo)) continue;
      if (contado.campo === 'pavimentos' && resumo.tipo === 'casa-terrea') continue;
      // em reforma de banheiro, "1 banheiro" é a própria obra
      if (contado.campo === 'banheiros' && modelo.locais?.some((l) => l.chave === 'banheiro') && Number(entendido.banheiros) === 1) continue;
      semUso.push(contado.texto);
    }
  }
  // palavras que as regras leram na frase inteira, sem tirar o trecho
  descartar(/\b(?:cerca de|uns|umas|quase|aproximadamente)\s+(?=\d|;)/g);
  descartar(/\bfarpad[oa]s?\b|\beucaliptos?\b|\bterre[ao]s?\b|\btronco de contencao\b/g);
  if (entendido.troca === true) descartar(/\b(?:troca|trocar|substituir|refazer|reforma|reformar)\b/g);
  // as palavras do tipo: as do que foi achado na frase e as do que ficou valendo
  const doTipo = [achado?.resumo, achado?.semModelo, achado?.semModelo?.comPalavra, resumo, { palavras: achado?.usadas }]
    .flatMap((dono) => dono?.palavras || [])
    .map((palavra) => prepararFrase(palavra))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const palavra of new Set(doTipo)) {
    descartar(new RegExp(`(?<![a-z0-9])${paraExpressao(palavra)}s?(?![a-z0-9])`, 'g'));
  }
  const vocabulario = vocabularioDoTipo(resumo, modelo, composicoes);
  // Sem o arquivo do modelo não dá para saber o que o tipo cobre: aí a leitura não aponta sobra nenhuma.
  const sabeOQueCobre = !resumo || Boolean(modelo);
  const sobras = sabeOQueCobre ? [...semUso, ...sobrasDaFrase(estado.texto, (palavra) => vocabulario.has(raiz(palavra)))] : [];

  // serviços que as sobras parecem pedir e que o tipo escolhido ainda não tem
  const jaTem = new Set(servicosDoModelo(modelo));
  const universo = composicoes?.servicos
    ? Object.keys(composicoes.servicos)
    : [...new Set(listaDeModelos(modelos).flatMap(servicosDoModelo))];
  const pedidos = [];
  for (const trecho of sobras) {
    for (const palavra of trecho.match(/[a-z]{3,}/g) || []) {
      for (const servico of servicosDaPalavra(palavra, universo)) {
        if (!jaTem.has(servico) && !pedidos.includes(servico)) pedidos.push(servico);
      }
    }
  }

  // devolve os trechos como a pessoa escreveu (com acento), sem repetir
  const comoEscreveu = new Map();
  for (const palavra of original.match(/[\p{L}\p{N}]+/gu) || []) {
    const chave = normalizar(palavra);
    if (!comoEscreveu.has(chave)) comoEscreveu.set(chave, palavra.toLocaleLowerCase('pt-BR'));
  }
  const naoEntendido = [...new Set(sobras.map((trecho) => trecho
    .split(' ')
    .map((palavra) => comoEscreveu.get(palavra) ?? palavra.replace('.', ','))
    .join(' ')
    .slice(0, TAMANHO_DA_SOBRA)))].slice(0, MAXIMO_DE_SOBRAS);
  const servicosSugeridos = [...new Set([...(semModelo && !resumo ? semModelo.servicos : []), ...pedidos])];

  const perguntas = [];
  const faltou = [...completo.faltou];
  // A pergunta do que não foi entendido ocupa uma das vagas: o campo que ficar sem pergunta continua
  // marcado em `faltou` e a tela de confirmação pede do mesmo jeito.
  const vagas = MAXIMO_DE_PERGUNTAS - (resumo && naoEntendido.length ? 1 : 0);
  if (!resumo) {
    perguntas.push({
      campo: 'tipo',
      texto: semModelo
        ? `Ainda não há modelo pronto para ${semModelo.nome}. Quer montar a obra escolhendo os serviços?`
        : 'O que você vai construir?',
      tipo: 'opcao',
      opcoes: [
        ...resumos(modelos).map((r) => ({ valor: r.tipo, rotulo: r.nome })),
        { valor: 'livre', rotulo: 'Outro tipo (montar por serviços)' },
      ],
      ...(semModelo ? { sugestao: 'livre' } : {}),
    });
    faltou.push('tipo');
  } else {
    const sabe = (campo) => {
      const valor = entendido[campo];
      return valor !== undefined && valor !== null && valor !== false && valor !== 0 && valor !== '';
    };
    for (const pergunta of resumo.perguntas || []) {
      if (perguntas.length >= vagas) break;
      if (sabe(pergunta.campo) || (pergunta.dispensa && sabe(pergunta.dispensa))) continue;
      const campo = (modelo?.campos || []).find((c) => c.campo === pergunta.campo);
      perguntas.push({
        campo: pergunta.campo,
        texto: pergunta.texto,
        tipo: campo?.tipo ?? 'numero',
        ...(campo?.unidade ? { unidade: campo.unidade } : {}),
        ...(campo && campo.padrao !== undefined ? { sugestao: campo.padrao } : {}),
      });
    }
    if (!modelo) {
      for (const campo of resumo.obrigatorios || []) if (!sabe(campo)) faltou.push(campo);
    }
    if (naoEntendido.length) {
      perguntas.push({
        campo: 'naoEntendido',
        texto: `Não entendi: ${naoEntendido.join(', ')}. Quer incluir como serviço?`,
        tipo: 'sim-nao',
        trechos: [...naoEntendido],
        servicos: [...pedidos],
      });
    }
  }

  return {
    frase: original,
    tipo: resumo?.tipo ?? null,
    nomeDoTipo: resumo?.nome ?? '',
    modoLivre: !resumo && Boolean(semModelo),
    citado: semModelo && !resumo ? semModelo.nome : null,
    servicosSugeridos,
    entendido,
    parametros: completo.parametros,
    presumido: completo.presumido,
    faltou: [...new Set(faltou)],
    naoEntendido,
    perguntas,
    nomeSugerido: nomeSugerido(resumo, completo.parametros),
  };
}

// ───────────────────────── parâmetros ─────────────────────────

// Mesma leitura dos outros campos de quantidade do app: "1.200" é mil e duzentos, "1.000,5" é mil e meio,
// "2.8" e "2,8" são dois e oito décimos. Texto que não é número devolve null (nunca vira outro número).
function lerNumero(valor) {
  return lerQuantidade(typeof valor === 'string' ? valor.trim() : valor);
}

function lerSimNao(valor) {
  if (typeof valor === 'string') return ['sim', 'true', '1', 's'].includes(normalizar(valor));
  return Boolean(valor);
}

function limitar(valor, campo) {
  let saida = valor;
  if (typeof campo.minimo === 'number' && saida < campo.minimo) saida = campo.minimo;
  if (typeof campo.maximo === 'number' && saida > campo.maximo) saida = campo.maximo;
  return saida;
}

/**
 * Campos que a tela de confirmação mostra para um modelo: os do modelo mais o padrão de acabamento.
 * @param {Modelo} modelo
 * @returns {Array<Campo|typeof CAMPO_PADRAO>}
 */
export function camposDoModelo(modelo) {
  return [...(modelo?.campos || []), CAMPO_PADRAO];
}

/**
 * Confere e completa os parâmetros com os valores iniciais do modelo. Não altera a entrada.
 * - número fora da faixa do campo é trazido para a faixa; contagem vira número inteiro;
 * - com largura e comprimento, a área é o produto dos dois;
 * - `faltou` lista os campos sem os quais não dá para estimar;
 * - `presumido` lista os campos que ficaram com o valor inicial;
 * - `ajustado` lista os campos que vieram fora da faixa e foram trazidos para ela;
 * - `naoLido` lista os campos que vieram preenchidos com algo que não é número (ficam como se não tivessem vindo).
 * @param {Record<string, unknown>} parametros
 * @param {Modelo} modelo
 * @returns {{parametros: Record<string, number|string|boolean>, faltou: string[], presumido: string[], ajustado: string[],
 *   naoLido: string[]}}
 */
export function completar(parametros, modelo) {
  const entrada = parametros || {};
  const saida = { tipo: modelo.tipo };
  const faltou = [];
  const presumido = [];
  const ajustado = [];
  const naoLido = [];
  const campos = modelo.campos || [];
  const temCampo = (nome) => campos.some((c) => c.campo === nome);

  const informado = {};
  for (const campo of campos) {
    const bruto = entrada[campo.campo];
    if (bruto === undefined || bruto === null || bruto === '') continue;
    if (campo.tipo === 'sim-nao') informado[campo.campo] = lerSimNao(bruto);
    else {
      const lido = lerNumero(bruto);
      if (lido !== null && lido >= 0) informado[campo.campo] = campo.tipo === 'inteiro' ? Math.round(lido) : lido;
      else naoLido.push(campo.campo);
    }
  }
  if (temCampo('area') && temCampo('largura') && temCampo('comprimento') && informado.largura > 0 && informado.comprimento > 0) {
    informado.area = Number((informado.largura * informado.comprimento).toFixed(2));
  }

  for (const campo of campos) {
    const nome = campo.campo;
    if (campo.tipo === 'sim-nao') {
      if (informado[nome] === undefined) {
        saida[nome] = Boolean(campo.padrao);
        presumido.push(nome);
      } else saida[nome] = informado[nome];
      continue;
    }
    let valor = informado[nome];
    if (valor === undefined || (campo.obrigatorio && !(valor > 0))) {
      if (typeof campo.padrao === 'number') {
        valor = campo.padrao;
        presumido.push(nome);
      } else {
        if (campo.obrigatorio) faltou.push(nome);
        continue;
      }
    }
    const naFaixa = limitar(valor, campo);
    if (naFaixa !== valor) ajustado.push(nome);
    saida[nome] = naFaixa;
  }

  if (PADROES.includes(entrada.padrao)) saida.padrao = entrada.padrao;
  else {
    saida.padrao = PADRAO_INICIAL;
    presumido.push('padrao');
  }
  if (typeof entrada.material === 'string' && entrada.material) saida.material = entrada.material;
  if (ehDia(entrada.inicioPrevisto)) saida.inicioPrevisto = entrada.inicioPrevisto;
  return { parametros: saida, faltou, presumido, ajustado, naoLido };
}

// ───────────────────────── do modelo ao plano ─────────────────────────

function escolherModelo(parametros, bases) {
  if (bases?.modelo && (!parametros?.tipo || bases.modelo.tipo === parametros.tipo)) return bases.modelo;
  return listaDeModelos(bases?.modelos).find((m) => m.tipo === parametros?.tipo) ?? null;
}

function textoDoNumero(valor) {
  return String(Number(Number(valor).toFixed(2))).replace('.', ',');
}

function variaveisDoModelo(parametros, modelo) {
  const variaveis = { nivel: Math.max(1, PADROES.indexOf(parametros.padrao) + 1) };
  for (const [nome, valor] of Object.entries(parametros)) {
    if (typeof valor === 'number' || typeof valor === 'boolean') variaveis[nome] = numeroDe(valor);
  }
  for (const [nome, regra] of Object.entries(modelo.derivados || {})) variaveis[nome] = calcular(regra, variaveis);
  return variaveis;
}

/**
 * Locais do modelo para as medidas dadas, com as medidas próprias de cada um.
 * @param {Modelo} modelo
 * @param {Record<string, number>} variaveis
 * @returns {Array<{chave: string, regra: string, nome: string, tipo: string, variaveis: Record<string, number>}>}
 */
function locaisDoModelo(modelo, variaveis) {
  const locais = [];
  const usadas = new Set();
  for (const regra of modelo.locais || []) {
    if (regra.se !== undefined && !calcular(regra.se, variaveis)) continue;
    const quantos = Math.max(0, Math.min(LIMITE_DE_LOCAIS, Math.round(calcular(regra.quantos ?? 1, variaveis))));
    for (let n = 1; n <= quantos && locais.length < LIMITE_DE_LOCAIS; n += 1) {
      const proprias = { n, quantosLocais: quantos };
      for (const [nome, expressao] of Object.entries(regra.valores || {})) {
        proprias[nome] = calcular(expressao, { ...variaveis, ...proprias });
      }
      let chave = quantos > 1 ? `${regra.chave}-${n}` : regra.chave;
      while (usadas.has(chave)) chave = `${chave}-b`;
      usadas.add(chave);
      locais.push({ chave, regra: regra.chave, molde: regra, nome: '', tipo: regra.tipo || 'parte', variaveis: proprias });
    }
  }

  // área de cada local: a regra dá a área, ou o local divide pelo peso o que sobra da área a repartir
  const total = calcular(modelo.areaDosLocais ?? 0, variaveis);
  let fixa = 0;
  let pesos = 0;
  for (const local of locais) {
    if (local.molde.area !== undefined) {
      local.variaveis.areaLocal = calcular(local.molde.area, { ...variaveis, ...local.variaveis });
      fixa += local.variaveis.areaLocal;
    } else if (local.molde.peso !== undefined) pesos += numeroDe(local.molde.peso);
  }
  const sobra = Math.max(0, total - fixa);
  for (const local of locais) {
    if (local.molde.area === undefined && local.molde.peso !== undefined) {
      local.variaveis.areaLocal = pesos > 0 ? (sobra * numeroDe(local.molde.peso)) / pesos : 0;
    }
  }

  for (const local of locais) {
    for (const [nome, expressao] of Object.entries(modelo.porLocal || {})) {
      local.variaveis[nome] = calcular(expressao, { ...variaveis, ...local.variaveis });
    }
    const todas = { ...variaveis, ...local.variaveis };
    const temNumero = String(local.molde.nome).includes('{n}');
    let nome = String(local.molde.nome).replace(/\{(\w+)\}/g, (_, v) => (Object.hasOwn(todas, v) ? textoDoNumero(todas[v]) : ''));
    if (!temNumero && local.variaveis.quantosLocais > 1) nome = `${nome} ${local.variaveis.n}`;
    local.nome = nome.replace(/\s+/g, ' ').trim();
    delete local.molde;
  }
  return locais;
}

/**
 * Linhas de serviço do modelo: uma por local em que a regra vale, com a medida calculada.
 * `grupo` é a ordem da regra; `posicao` é a vez do local dentro da regra (um local depois do outro).
 */
function linhasDoModelo(modelo, locais, variaveis) {
  const linhas = [];
  for (const regra of modelo.etapas || []) {
    if (regra.se !== undefined && !calcular(regra.se, variaveis)) continue;
    const onde = Array.isArray(regra.onde) ? regra.onde : [regra.onde];
    let posicao = 0;
    for (const local of locais) {
      if (!onde.includes(local.regra)) continue;
      const medida = calcular(regra.medida, { ...variaveis, ...local.variaveis });
      if (!(medida > 0)) continue;
      linhas.push({ servico: regra.servico, medida, local: local.chave, grupo: Number(regra.ordem) || 0, posicao });
      posicao += 1;
    }
  }
  return linhas;
}

// ───────────────────────── do plano aos documentos ─────────────────────────

/**
 * Transforma locais e linhas de serviço em documentos de `locais`, `etapas`, `itens` e `revisoes`.
 * @param {{tipo: string, nome: string, parametros: object, area: number|null,
 *   locais: Array<{chave: string, nome: string, tipo: string}>,
 *   linhas: Array<{servico: string, medida: number, local: string, grupo: number, posicao: number}>}} plano
 * @param {Bases} bases
 * @returns {Estimativa}
 */
function montar(plano, bases) {
  if (typeof bases?.novoId !== 'function') throw new Error('estimador: falta novoId');
  const servicos = bases?.composicoes?.servicos;
  if (!servicos || typeof servicos !== 'object') throw new Error('estimador: faltam as composições');
  const obra = bases.obra ?? null;
  const inicio = [bases.inicioPrevisto, plano.parametros?.inicioPrevisto, bases.hoje].find(ehDia) ?? null;
  const avisos = [];
  const ignorados = [];

  const validas = [];
  for (const linha of plano.linhas.slice(0, LIMITE_DE_ETAPAS)) {
    const servico = Object.hasOwn(servicos, linha.servico) ? servicos[linha.servico] : null;
    if (!servico) {
      if (!ignorados.includes(linha.servico)) ignorados.push(String(linha.servico));
      continue;
    }
    if (!(Number(linha.medida) > 0)) continue;
    validas.push({ ...linha, dados: servico });
  }

  // ordem final: cada (ordem da regra, vez do local) vira um número seguido; iguais andam juntos
  const chaveDaOrdem = (linha) => `${linha.grupo}/${linha.posicao}`;
  const pares = [...new Map(validas.map((l) => [chaveDaOrdem(l), [l.grupo, l.posicao]])).values()]
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const ordemFinal = new Map(pares.map(([grupo, posicao], i) => [`${grupo}/${posicao}`, i + 1]));

  const usados = new Set(validas.map((l) => l.local));
  const locais = plano.locais
    .filter((local) => usados.has(local.chave))
    .map((local, i) => ({ id: bases.novoId(), obra, nome: local.nome, tipo: local.tipo, ordem: i + 1, chave: local.chave }));
  const localPorChave = new Map(locais.map((l) => [l.chave, l]));

  validas.sort((a, b) => ordemFinal.get(chaveDaOrdem(a)) - ordemFinal.get(chaveDaOrdem(b))
    || localPorChave.get(a.local).ordem - localPorChave.get(b.local).ordem);

  const etapasSemData = [];
  const itens = [];
  let temEstrutural = false;
  for (const linha of validas) {
    const { dados } = linha;
    const local = localPorChave.get(linha.local);
    const medida = Number(Number(linha.medida).toFixed(2));
    const estrutural = dados.estrutural === true;
    const disciplina = DISCIPLINAS.includes(dados.disciplina) ? dados.disciplina : 'outras';
    const etapa = {
      id: bases.novoId(),
      obra,
      local: local.id,
      servico: linha.servico,
      nome: dados.nome,
      disciplina,
      ordem: ordemFinal.get(chaveDaOrdem(linha)),
      inicioPrevisto: null,
      fimPrevisto: null,
      duracaoDias: duracaoDaEtapa(dados, linha.medida),
      situacao: 'nao-iniciada',
      percentual: 0,
      cobreInstalacoes: dados.cobreInstalacoes === true,
      estrutural,
      medida,
      unidade: dados.unidade,
    };
    etapasSemData.push(etapa);
    if (estrutural) temEstrutural = true;
    for (const insumo of dados.insumos || []) {
      // regra 9: em etapa estrutural só entra quantidade global, sem detalhe de projeto
      if (estrutural && !insumoGlobal(insumo)) {
        avisos.push(`item fora da estimativa de "${dados.nome}": só o projeto define esse detalhe`);
        continue;
      }
      const quantidade = quantidadeDoInsumo(insumo, linha.medida);
      if (!(quantidade > 0)) continue;
      itens.push({
        id: bases.novoId(),
        obra,
        etapa: etapa.id,
        local: local.id,
        disciplina,
        codigo: insumo.codigo,
        descricao: insumo.descricao,
        unidade: insumo.unidade,
        quantidade,
        categoria: insumo.categoria === 'mao-de-obra' ? 'mao-de-obra' : 'material',
        origem: 'estimado',
        confirmadoPor: null,
        precoInformado: null,
        ativo: true,
      });
    }
  }
  if (temEstrutural) avisos.unshift(AVISO_ESTRUTURAL);
  for (const servico of ignorados) avisos.push(`serviço sem composição: ${servico}`);

  const etapas = datasDasEtapas(etapasSemData, inicio);
  const agora = bases.agora ?? (ehDia(bases.hoje) ? `${bases.hoje}T12:00:00` : null);
  const revisoes = revisoesIniciais({
    obra, itens, novoId: bases.novoId, agora, autor: bases.autor ?? null, ...(bases.autorNome ? { autorNome: bases.autorNome } : {}),
  }, bases.contexto);

  return {
    tipo: plano.tipo,
    nome: plano.nome,
    parametros: plano.parametros,
    area: plano.area,
    inicioPrevisto: inicio,
    fimPrevisto: fimPrevistoDaObra(etapas),
    locais,
    etapas,
    itens,
    revisoes,
    avisos: [...new Set(avisos)],
    ignorados,
  };
}

/**
 * Estimativa de uma obra a partir dos parâmetros e do modelo do tipo: locais, etapas (com ordem,
 * disciplina, duração, datas a partir do início previsto, cobreInstalacoes e estrutural),
 * itens de material e de mão de obra (todos "estimado") e a R00 de cada disciplina.
 * Não altera os parâmetros nem as bases.
 * @param {Record<string, unknown>} parametros o que `interpretar` devolveu, com as respostas
 * @param {Bases} bases
 * @returns {Estimativa}
 * @throws {Error} sem modelo para o tipo (use `montarLivre`) ou sem as medidas que o modelo exige
 */
export function estimar(parametros, bases) {
  const modelo = escolherModelo(parametros, bases);
  if (!modelo) throw new Error(`estimador: não há modelo para "${parametros?.tipo ?? ''}"; use o modo livre`);
  const { parametros: completos, faltou } = completar(parametros, modelo);
  if (faltou.length) throw new Error(`estimador: faltam medidas (${faltou.join(', ')})`);
  const variaveis = variaveisDoModelo(completos, modelo);
  const locais = locaisDoModelo(modelo, variaveis);
  const linhas = linhasDoModelo(modelo, locais, variaveis);
  return montar({
    tipo: modelo.tipo,
    nome: modelo.nome,
    parametros: completos,
    area: typeof completos.area === 'number' ? completos.area : null,
    locais,
    linhas,
  }, bases);
}

/**
 * Serviços que a pessoa pode escolher no modo livre, na ordem típica de execução.
 * @param {Composicoes} composicoes
 * @returns {Array<{codigo: string, nome: string, unidade: string, oQueMedir: string, disciplina: string,
 *   estrutural: boolean, cobreInstalacoes: boolean, fase: number}>}
 */
export function servicosDoModoLivre(composicoes) {
  return Object.entries(composicoes?.servicos || {})
    .map(([codigo, s]) => ({
      codigo,
      nome: s.nome,
      unidade: s.unidade,
      oQueMedir: s.oQueMedir || '',
      disciplina: DISCIPLINAS.includes(s.disciplina) ? s.disciplina : 'outras',
      estrutural: s.estrutural === true,
      cobreInstalacoes: s.cobreInstalacoes === true,
      fase: Number(s.fase) || 0,
    }))
    .sort((a, b) => a.fase - b.fase || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Modo livre: monta locais, etapas, itens e a R00 a partir dos serviços que a pessoa escolheu.
 * Cada linha é um serviço em um local, com a medida na unidade do serviço. Linhas com o mesmo
 * serviço e o mesmo local são somadas. A ordem das etapas segue a fase de cada serviço (ou o
 * campo `ordem` da linha, se vier); o mesmo serviço em locais diferentes é feito um depois do outro.
 * @param {Array<{servico: string, medida: number|string, local?: string, ordem?: number}>} lista
 * @param {Bases & {parametros?: object}} bases
 * @returns {Estimativa}
 */
export function montarLivre(lista, bases) {
  const servicos = bases?.composicoes?.servicos || {};
  const locais = [];
  const chaveDoLocal = new Map();
  const juntas = new Map();
  for (const linha of lista || []) {
    if (!linha || typeof linha.servico !== 'string') continue;
    const medida = lerNumero(linha.medida);
    if (medida === null || !(medida > 0)) continue;
    const nome = String(linha.local ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || LOCAL_GERAL;
    const igual = normalizar(nome);
    if (!chaveDoLocal.has(igual)) {
      if (locais.length >= LIMITE_DE_LOCAIS) continue;
      const chave = `local-${locais.length + 1}`;
      chaveDoLocal.set(igual, chave);
      locais.push({ chave, nome, tipo: igual === normalizar(LOCAL_GERAL) ? 'geral' : 'parte' });
    }
    const local = chaveDoLocal.get(igual);
    const id = `${linha.servico}/${local}`;
    const existente = juntas.get(id);
    if (existente) existente.medida += medida;
    else {
      const fase = Object.hasOwn(servicos, linha.servico) ? Number(servicos[linha.servico].fase) || 0 : 0;
      const ordem = Number(linha.ordem);
      juntas.set(id, { servico: linha.servico, medida, local, grupo: Number.isFinite(ordem) && linha.ordem !== undefined && linha.ordem !== null ? ordem : fase });
    }
  }
  const vez = new Map();
  const linhas = [...juntas.values()].map((linha) => {
    const chave = `${linha.grupo}/${linha.servico}`;
    const posicao = vez.get(chave) ?? 0;
    vez.set(chave, posicao + 1);
    return { ...linha, posicao };
  });
  const padrao = PADROES.includes(bases?.parametros?.padrao) ? bases.parametros.padrao : PADRAO_INICIAL;
  return montar({
    tipo: 'livre',
    nome: 'Obra montada por serviços',
    parametros: {
      ...(bases?.parametros || {}),
      tipo: 'livre',
      padrao,
      servicos: linhas.map((l) => ({ servico: l.servico, medida: Number(l.medida.toFixed(2)), local: locais.find((x) => x.chave === l.local).nome })),
    },
    area: null,
    locais,
    linhas,
  }, bases);
}

// ───────────────────────── obra de exemplo ─────────────────────────

/**
 * Documentos da obra de demonstração, a partir de dados/obra-exemplo.json: a casa, a obra, a
 * estimativa inteira (locais, etapas, itens e R00), as pessoas, a equipe e alguns registros.
 * Tudo sai com nomes de exemplo, sem telefone, com CPF e Pix de exemplo. Não grava nada:
 * devolve as listas por coleção, para a tela gravar em uma transação.
 * @param {object} exemplo conteúdo de dados/obra-exemplo.json
 * @param {Bases & {conta: {id: string, nome?: string, celular?: string}, mes?: string|null, idAleatorio?: () => string}} bases
 *   conta: quem vai ser o titular. mes: mês da tabela de preços da obra.
 * @returns {Record<string, object[]>} documentos por coleção (casas, obras, membros, equipe, combinados,
 *   fornecedores, locais, etapas, itens, revisoes, presencas, vales, medicoes, compras, documentos)
 */
export function registrosDoExemplo(exemplo, bases) {
  if (!bases?.conta?.id) throw new Error('estimador: falta a conta do titular');
  if (!ehDia(bases.hoje)) throw new Error('estimador: falta o dia de hoje');
  const { novoId, hoje } = bases;
  const dia = (diasAtras) => somarDias(hoje, -Math.abs(Number(diasAtras) || 0));
  const dadosDaObra = exemplo.obra || {};
  const notaEm = { nome: dadosDaObra.notaEm?.nome || 'Titular (exemplo)', documento: '000.000.000-00' };

  const casa = {
    id: novoId(),
    endereco: exemplo.casa?.endereco || 'Endereço de exemplo',
    cidade: exemplo.casa?.cidade || 'Cidade Exemplo',
    uf: exemplo.casa?.uf || 'EX',
    locais: [],
    notaEm: { ...notaEm },
    exemplo: true,
  };
  const obraId = novoId();
  const inicioPrevisto = dia(dadosDaObra.inicioHaDias ?? 0);
  const estimativa = estimar(exemplo.parametros, { ...bases, obra: obraId, inicioPrevisto, autorNome: bases.autorNome });
  casa.locais = estimativa.locais.map((l) => ({ nome: l.nome, tipo: l.tipo }));
  const obra = {
    id: obraId,
    casa: casa.id,
    nome: dadosDaObra.nome || 'Casa de exemplo',
    tipo: estimativa.tipo,
    cidade: casa.cidade,
    uf: casa.uf,
    posicao: null,
    area: estimativa.area,
    padrao: estimativa.parametros.padrao,
    situacao: 'ativa',
    titular: bases.conta.id,
    notaEm: { ...notaEm },
    inicioPrevisto,
    tabelaPrecos: { regiao: 'exemplo', mes: bases.mes ?? null },
    diaFechamento: dadosDaObra.diaFechamento ?? 5,
    horaFechamento: dadosDaObra.horaFechamento || '16:00',
    raioKm: dadosDaObra.raioKm ?? 15,
    lojasCredenciadas: dadosDaObra.lojasCredenciadas || 'perguntar',
    parametros: { ...estimativa.parametros, frase: exemplo.frase || '' },
    exemplo: true,
  };

  const localPorChave = new Map(estimativa.locais.map((l) => [l.chave, l]));
  const etapaDe = (ref) => estimativa.etapas.find((e) => e.servico === ref?.servico && e.local === localPorChave.get(ref?.local ?? 'geral')?.id) ?? null;

  // andamento: algumas etapas já feitas ou começadas
  const andamento = new Map();
  for (const passo of exemplo.andamento || []) {
    const etapa = etapaDe(passo);
    if (etapa) andamento.set(etapa.id, passo);
  }
  const etapas = estimativa.etapas.map((etapa) => {
    const passo = andamento.get(etapa.id);
    if (!passo) return etapa;
    const concluida = passo.situacao === 'concluida';
    return { ...etapa, situacao: concluida ? 'concluida' : 'em-andamento', percentual: concluida ? 100 : Math.max(0, Math.min(99, Math.round(Number(passo.percentual) || 0))) };
  });

  const equipePorChave = new Map();
  const equipe = (exemplo.equipe || []).map((p) => {
    const pessoa = {
      id: novoId(), obra: obraId, nome: p.nome, funcao: p.funcao || '', cpf: '000.000.000-00', pix: 'chave-exemplo',
      conta: null, registrado: false, situacao: 'ativo', exemplo: true,
    };
    equipePorChave.set(p.chave, pessoa);
    return pessoa;
  });

  const convite = () => (typeof bases.idAleatorio === 'function' ? bases.idAleatorio() : novoId());
  const membroPorChave = new Map();
  const titular = {
    id: novoId(), obra: obraId, conta: bases.conta.id, nome: bases.conta.nome || '', celular: bases.conta.celular || '',
    papel: 'titular', disciplinas: [], permissoes: [], situacao: 'ativo', convite: null, equipe: null,
  };
  const membros = [titular, ...(exemplo.membros || []).map((m) => {
    const membro = {
      id: novoId(), obra: obraId, conta: null, nome: m.nome, celular: '', papel: m.papel,
      disciplinas: (Array.isArray(m.disciplinas) ? m.disciplinas : []).filter((d) => DISCIPLINAS.includes(d)), permissoes: [],
      situacao: 'ativo', convite: convite(), equipe: equipePorChave.get(m.equipe)?.id ?? null,
    };
    membroPorChave.set(m.chave, membro);
    return membro;
  })];

  const combinados = (exemplo.combinados || []).filter((c) => equipePorChave.has(c.pessoa)).map((c) => ({
    id: novoId(),
    obra: obraId,
    pessoa: equipePorChave.get(c.pessoa).id,
    forma: c.forma,
    valor: Math.round(Number(c.valor) || 0),
    etapas: (c.etapas || []).map(etapaDe).filter(Boolean).map((e) => e.id),
    areaTotal: c.areaTotal ?? null,
    periodicidade: c.periodicidade ?? null,
    diaPagamento: c.diaPagamento ?? null,
    percentualPago: 0,
    ativo: true,
  }));

  const lojaPorChave = new Map();
  const fornecedores = (exemplo.fornecedores || []).map((f) => {
    const quemIndicou = membroPorChave.get(f.indicadoPor) ?? null;
    const loja = {
      id: novoId(), obra: obraId, nome: f.nome, whatsapp: '', categorias: [...(f.categorias || [])],
      origem: f.origem === 'indicado' && quemIndicou ? 'indicado' : 'titular',
      indicadoPor: f.origem === 'indicado' && quemIndicou ? quemIndicou.id : null,
      indicadoPorNome: f.origem === 'indicado' && quemIndicou ? quemIndicou.nome : '',
      distanciaKm: f.distanciaKm ?? null, avaliacao: f.avaliacao ?? null, pedidoMinimo: f.pedidoMinimo ?? null, exemplo: true,
    };
    lojaPorChave.set(f.chave, loja);
    return loja;
  });

  // uma presença por pessoa e dia: o id é a pessoa mais o dia (se o exemplo repetir, vale a última)
  const presencaPorId = new Map();
  for (const p of (exemplo.presencas || []).filter((x) => equipePorChave.has(x.pessoa))) {
    const pessoa = equipePorChave.get(p.pessoa).id;
    const id = idDaPresenca(pessoa, dia(p.haDias));
    presencaPorId.set(id, { id, obra: obraId, pessoa, dia: dia(p.haDias), fracao: Number(p.fracao) === 0.5 ? 0.5 : 1, marcadoPor: titular.id });
  }
  const presencas = [...presencaPorId.values()];
  const vales = (exemplo.vales || []).filter((v) => equipePorChave.has(v.pessoa)).map((v) => ({
    id: novoId(), obra: obraId, pessoa: equipePorChave.get(v.pessoa).id, valor: Math.round(Number(v.valor) || 0), dia: dia(v.haDias), descontado: 0,
  }));

  const compras = (exemplo.compras || []).map((c) => {
    const loja = lojaPorChave.get(c.loja) ?? null;
    const linhas = (c.itens || []).map((linha) => {
      const etapa = etapaDe(linha);
      const item = estimativa.itens.find((i) => i.codigo === linha.codigo && (!etapa || i.etapa === etapa.id)) ?? null;
      return {
        item: item?.id ?? null, codigo: linha.codigo, descricao: item?.descricao ?? linha.descricao ?? linha.codigo,
        quantidade: Number(linha.quantidade) || 0, valor: Math.round(Number(linha.valor) || 0),
      };
    });
    return {
      id: novoId(), obra: obraId, cotacao: null, proposta: null, loja: loja?.id ?? null, lojaNome: loja?.nome ?? (c.lojaNome || 'Loja Exemplo'),
      tipo: c.tipo === 'servico' ? 'servico' : 'material', itens: linhas,
      valor: linhas.reduce((soma, l) => soma + l.valor, 0) || Math.round(Number(c.valor) || 0),
      data: dia(c.haDias), nota: null, situacaoFiscal: 'sem-nota', tabelaMes: bases.mes ?? null, recebimento: null, devolucao: null,
    };
  });

  // medição já confirmada pelo titular: é ela que vale para quem trabalha por empreitada
  const agora = bases.agora ?? `${hoje}T12:00:00`;
  const medicoes = (exemplo.andamento || []).filter((passo) => passo.medicaoConfirmada && etapaDe(passo)).map((passo) => ({
    id: novoId(), obra: obraId, etapa: etapaDe(passo).id,
    percentual: passo.situacao === 'concluida' ? 100 : Math.max(0, Math.min(99, Math.round(Number(passo.percentual) || 0))),
    foto: null, confirmadaPor: titular.id, confirmadaEm: agora, criadoEm: agora,
  }));

  const documentos = (exemplo.documentos || []).map((d) => ({
    id: novoId(), obra: obraId, tipo: d.tipo, situacao: d.situacao || 'a-fazer', arquivo: null, lembrarEm: null,
  }));

  return {
    casas: [casa],
    obras: [obra],
    membros,
    equipe,
    combinados,
    fornecedores,
    locais: estimativa.locais,
    etapas,
    itens: estimativa.itens,
    revisoes: estimativa.revisoes,
    presencas,
    vales,
    medicoes,
    compras,
    documentos,
  };
}
