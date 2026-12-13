// Estimador por regras: lê a frase da pessoa, entende o tipo de obra e as medidas e monta
// locais, etapas, itens (material e mão de obra) e a revisão R00 de cada disciplina.
//
// De onde vêm os números: dados/composicoes.json (consumo por unidade de cada serviço, equipe típica e rendimento por
// dia: valores de referência de mercado, revisados) e dados/modelos/<tipo>.json (como as medidas viram locais, etapas e
// quantidades: exemplo, a revisar por engenheiro). A obra real pede conferência de profissional. Estimativa não é projeto: tudo nasce "estimado" e, nas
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
import { lerQuantidade, formatarQuantidade } from './dinheiro.js';
import { fatorDoAcoDoGalpao } from './estrutura-sugerida.js';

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
 * @property {number} diasPorUnidade dias corridos por unidade, com uma equipe típica (1 ÷ produtividadeDia × 30 ÷ 22)
 * @property {Array<{funcao: string, qtd: number}>} [equipe] a equipe típica (as funções são as dos insumos mo-<função>)
 * @property {number} [produtividadeDia] quanto a equipe típica faz num dia de trabalho, na unidade do serviço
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
 * @property {boolean} [opcional] fica vazio quando a pessoa não diz (sem valor inicial); no sim-não, fica de fora
 * @property {string} [padraoDe] sim-não sem resposta vale o que a pessoa disse deste outro campo (a churrasqueira da
 *   casa segue a área gourmet)
 * @property {string} [grupo] 'comodos': cômodo que a casa pode ter (a tela pode mostrar junto)
 */

/**
 * @typedef {object} Modelo
 * @property {boolean} exemplo
 * @property {string} tipo
 * @property {string} nome
 * @property {string[]} palavras palavras-chave, sem acento e em minúsculas
 * @property {string[]} [par] quando a frase traz "A por B", para quais campos vão o maior e o menor
 * @property {Medidas} [medidas] campos do terreno e da construção (ver Medidas)
 * @property {string[]} [partes] campos que a frase liga por palavra ("garagem para 2 carros", "varanda", "suíte",
 *   "intertravado"): ver PARTES_DA_FRASE. Tipo sem a parte deixa a palavra como "não entendi".
 * @property {{minimo: number, maximo: number}} [areaPorQuarto] área construída por quarto que é comum (referência, não regra)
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
 * Medidas de terreno e de construção de um modelo. O terreno nunca vira área construída: a estimativa usa só a
 * área da construção; o terreno serve para conferir se a obra cabe e para a limpeza do terreno.
 * @typedef {object} Medidas
 * @property {{largura: string, comprimento: string, area: string}} [terreno] nomes dos campos do terreno
 * @property {{largura: string, comprimento: string, area: string, andares?: string}} [construcao] nomes dos campos
 *   da construção. Com `andares`, largura × comprimento é a área do térreo e a área construída soma os andares.
 * @property {'perguntar'|'construcao'} [parSozinho] "A x B" sem dizer se é terreno ou construção: pergunta, ou é a construção
 * @property {string} [perimetro] campo que pode vir do perímetro do terreno (muro e cerca)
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
  'reforma-cozinha', 'ampliacao', 'laje', 'calcada', 'piscina', 'fossa', 'area-gourmet', 'garagem',
  'predio', 'apartamento-reforma', 'apartamento-acabamento', 'chale',
  'serralheria-portao', 'serralheria-grade', 'serralheria-guarda-corpo', 'serralheria-cobertura',
  'serralheria-mezanino', 'serralheria-escada', 'serralheria-alambrado', 'esquadria-janela',
  'esquadria-porta',
  'vidro-box', 'vidro-espelho', 'vidro-sacada', 'vidro-sob-medida',
  // Serviços avulsos de eletricista e de encanador (só o serviço, sem a casa inteira; pedido do dono, 12/12/2026).
  'eletricista-instalacao', 'eletricista-fiacao', 'eletricista-pontos', 'eletricista-quadro', 'eletricista-entrada',
  'eletricista-chuveiro', 'eletricista-aterramento', 'eletricista-spots', 'eletricista-fita-led',
  'eletricista-ventilador', 'eletricista-ar', 'eletricista-carro', 'eletricista-infra', 'encanador-pontos',
  'encanador-esgoto', 'encanador-tubulacao', 'encanador-caixa-dagua', 'encanador-aquecedor', 'encanador-solar',
  'encanador-vaso', 'encanador-pia', 'encanador-tanque', 'encanador-torneira', 'encanador-vazamento',
  'encanador-caixa-gordura', 'encanador-bomba', 'encanador-gas',
]);

/** Marca de todo índice e de todo modelo. */
export const AVISO_EXEMPLO = 'exemplo, a revisar por engenheiro';
/**
 * Marca de dados/composicoes.json desde a revisão dos índices (12/12/2026): consumo e rendimento da mão de obra são
 * valores de referência de mercado, revisados; a obra real pede conferência de profissional.
 */
export const AVISO_DAS_COMPOSICOES = 'valores de referência de mercado, revisados; a obra real pede conferência de profissional';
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
  // o aço do galpão pelo vão e pela altura (a regra única de js/nucleo/estrutura-sugerida.js; decisão do dono, 13/12/2026)
  fatorDoAcoDoGalpao: (vao, altura) => fatorDoAcoDoGalpao(vao, altura),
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
    palavras: ['casa terrea', 'casa', 'residencia', 'moradia', 'kitnet'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área construída, em m²?' },
      { campo: 'quartos', texto: 'Quantos quartos?' },
    ],
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area' },
      parSozinho: 'perguntar',
    },
    partes: ['suites', 'lavabos', 'vagas', 'varanda', 'escritorio', 'closet', 'despensa', 'gourmet', 'churrasqueira', 'fogaoLenha', 'circulacao'],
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
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area', andares: 'pavimentos' },
      parSozinho: 'perguntar',
    },
    partes: ['suites', 'lavabos', 'vagas', 'varanda', 'escritorio', 'closet', 'despensa', 'gourmet', 'churrasqueira', 'fogaoLenha', 'circulacao'],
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
    medidas: { terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' }, perimetro: 'comprimento' },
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
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'largura', comprimento: 'comprimento', area: 'area' },
      parSozinho: 'construcao',
    },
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
    medidas: { terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' }, perimetro: 'comprimento' },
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
  {
    tipo: 'reforma-cozinha',
    nome: 'Reforma de cozinha',
    palavras: [
      'reforma de cozinha', 'reforma da cozinha', 'reforma na cozinha', 'reforma cozinha', 'reforma de uma cozinha',
      'reformar a cozinha', 'reformar cozinha', 'reformar uma cozinha', 'reformar minha cozinha',
    ],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [{ campo: 'area', texto: 'Qual é a área da cozinha, em m²?' }],
    partes: ['bancada'],
  },
  {
    tipo: 'ampliacao',
    nome: 'Ampliação',
    palavras: ['ampliacao', 'ampliar', 'puxadinho', 'aumentar a casa', 'aumento da casa', 'mais um quarto'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área a ampliar, em m²?' },
      { campo: 'quartos', texto: 'Quantos quartos novos?' },
    ],
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area' },
      parSozinho: 'construcao',
    },
  },
  {
    tipo: 'laje',
    nome: 'Laje (cobertura em laje)',
    palavras: ['laje', 'bater laje', 'bater a laje', 'cobertura em laje', 'cobertura de laje', 'laje de cobertura'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [{ campo: 'area', texto: 'Qual é a área da laje, em m²?' }],
    partes: ['terraco'],
  },
  {
    tipo: 'calcada',
    nome: 'Calçada e passeio',
    palavras: ['calcada', 'passeio', 'calcamento', 'passeio publico'],
    obrigatorios: ['area'],
    perguntas: [
      { campo: 'comprimento', texto: 'Qual é o comprimento da calçada, em metros?', dispensa: 'area' },
      { campo: 'largura', texto: 'Qual é a largura da calçada, em metros?', dispensa: 'area' },
    ],
    partes: ['intertravado'],
  },
  {
    tipo: 'piscina',
    nome: 'Piscina',
    palavras: ['piscina'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura da piscina, em metros?', dispensa: 'area' },
      { campo: 'comprimento', texto: 'Qual é o comprimento da piscina, em metros?', dispensa: 'area' },
    ],
  },
  {
    tipo: 'fossa',
    nome: 'Fossa e sumidouro',
    palavras: ['fossa', 'fossa septica', 'sumidouro', 'fossa e sumidouro'],
    obrigatorios: ['pessoas'],
    perguntas: [
      { campo: 'pessoas', texto: 'Quantas pessoas moram na casa?' },
      { campo: 'comprimento', texto: 'Qual é a distância da casa até a fossa, em metros?' },
    ],
  },
  {
    tipo: 'area-gourmet',
    nome: 'Área gourmet',
    palavras: ['area gourmet', 'espaco gourmet', 'varanda gourmet', 'churrasqueira', 'quiosque', 'fogao a lenha', 'fogao de lenha', 'forno a lenha'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [{ campo: 'area', texto: 'Qual é a área coberta da área gourmet, em m²?' }],
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area' },
      parSozinho: 'construcao',
    },
    partes: ['churrasqueira', 'fogaoLenha', 'forno', 'bancada'],
  },
  {
    tipo: 'garagem',
    nome: 'Garagem ou edícula',
    palavras: ['garagem', 'edicula', 'garagem coberta', 'abrigo de carro', 'abrigo para carro'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área construída, em m²?' },
      { campo: 'vagas', texto: 'Quantos carros?' },
    ],
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area' },
      parSozinho: 'construcao',
    },
    partes: ['vagas', 'comodo'],
  },
  {
    tipo: 'predio',
    nome: 'Prédio de apartamentos',
    palavras: [
      'predio', 'edificio', 'predinho', 'predio residencial', 'edificio residencial', 'predio de apartamentos', 'edificio de apartamentos',
    ],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área construída do prédio, somando todos os andares, em m²?' },
      { campo: 'pavimentos', texto: 'Quantos andares, contando o térreo?' },
    ],
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area', andares: 'pavimentos' },
      parSozinho: 'construcao',
    },
    partes: ['garagemTerreo', 'elevador'],
  },
  {
    tipo: 'apartamento-reforma',
    nome: 'Reforma de apartamento',
    palavras: [
      'reforma de apartamento', 'reforma do apartamento', 'reforma no apartamento', 'reforma apartamento', 'reformar apartamento', 'reformar o apartamento', 'reformar meu apartamento', 'reformar um apartamento', 'reforma de apto', 'reformar apto', 'apartamento', 'apto',
    ],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área do apartamento, em m²?' },
      { campo: 'quartos', texto: 'Quantos quartos?' },
    ],
  },
  {
    tipo: 'apartamento-acabamento',
    nome: 'Acabamento de apartamento novo',
    palavras: [
      'acabamento de apartamento', 'acabamento do apartamento', 'acabamento no apartamento', 'apartamento novo', 'apartamento na planta', 'apartamento no osso', 'apartamento no contrapiso', 'apartamento na entrega', 'acabamento de apto', 'apto novo', 'apto na planta',
    ],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área do apartamento, em m²?' },
      { campo: 'quartos', texto: 'Quantos quartos?' },
    ],
  },
  {
    tipo: 'chale',
    nome: 'Chalé',
    palavras: ['chale', 'cabana', 'casa a frame', 'a frame', 'chale alpino', 'chale de montanha'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área do chão do chalé, em m²?' },
      { campo: 'quartos', texto: 'Quantos quartos?' },
    ],
    medidas: {
      terreno: { largura: 'terrenoLargura', comprimento: 'terrenoComprimento', area: 'terrenoArea' },
      construcao: { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area' },
      parSozinho: 'construcao',
    },
    partes: ['mezanino', 'madeira', 'metalico', 'vidro', 'varanda'],
  },
  // Serralheria e esquadrias (pedido do dono, 12/12/2026)
  {
    tipo: 'serralheria-portao',
    nome: 'Portão',
    palavras: [
      'portao', 'portoes', 'portao de correr', 'portao de abrir', 'portao basculante', 'portao seccionado', 'portao de garagem', 'portao automatico', 'portao eletronico', 'portao social', 'portao de ferro', 'portao de aco', 'portao de aluminio', 'portao de grade', 'portao de chapa', 'portao deslizante', 'porta de enrolar', 'porta de aco de enrolar',
    ],
    obrigatorios: ['largura'],
    metrosSoltos: 'largura',
    par: ['largura', 'altura'],
    parNaOrdem: true,
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura do portão, em metros?' },
      { campo: 'altura', texto: 'E a altura, em metros?' },
    ],
    partes: ['modeloPortao', 'materialPortao', 'automatico'],
    contavel: true,
  },
  {
    tipo: 'serralheria-grade',
    nome: 'Grade de janela e de proteção',
    palavras: [
      'grade', 'grade de janela', 'grade de protecao', 'grade de ferro', 'grade de porta', 'grade de seguranca', 'grade de aco', 'grade para janela',
    ],
    obrigatorios: ['largura'],
    metrosSoltos: 'largura',
    par: ['largura', 'altura'],
    parNaOrdem: true,
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura de cada grade, em metros?' },
      { campo: 'quantidade', texto: 'Quantas grades?' },
    ],
    partes: ['trabalhada'],
    contavel: true,
  },
  {
    tipo: 'serralheria-guarda-corpo',
    nome: 'Guarda-corpo e corrimão',
    palavras: [
      'guarda-corpo', 'guarda corpo', 'guarda-corpos', 'corrimao', 'corrimoes', 'parapeito', 'grade de sacada', 'grade de varanda', 'guarda-corpo de escada', 'corrimao de escada', 'guarda corpo de sacada', 'guarda-corpo de sacada',
    ],
    obrigatorios: ['comprimento'],
    metrosSoltos: 'comprimento',
    perguntas: [
      { campo: 'comprimento', texto: 'Quantos metros de guarda-corpo ou de corrimão?' },
    ],
    partes: ['soCorrimao', 'materialGc'],
  },
  {
    tipo: 'serralheria-cobertura',
    nome: 'Cobertura metálica (policarbonato ou telha)',
    palavras: [
      'cobertura metalica', 'cobertura de policarbonato', 'cobertura em policarbonato', 'policarbonato', 'telhado de policarbonato', 'cobertura de aco', 'cobertura de ferro', 'cobertura de telha metalica', 'toldo metalico', 'pergolado metalico', 'pergolado de ferro', 'cobertura de garagem metalica',
    ],
    obrigatorios: ['largura', 'comprimento'],
    par: ['comprimento', 'largura'],
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura da cobertura, em metros?' },
      { campo: 'comprimento', texto: 'E o comprimento, em metros?' },
    ],
    partes: ['telha', 'calha'],
  },
  {
    tipo: 'serralheria-mezanino',
    nome: 'Mezanino metálico',
    palavras: [
      'mezanino metalico', 'mezanino de ferro', 'mezanino de aco', 'estrutura de mezanino', 'mezanino em estrutura metalica', 'mezanino de loja',
    ],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [
      { campo: 'area', texto: 'Qual é a área do mezanino, em m²?' },
    ],
    partes: ['pisoMezanino', 'escada'],
  },
  {
    tipo: 'serralheria-escada',
    nome: 'Escada metálica',
    palavras: [
      'escada metalica', 'escada de ferro', 'escada de aco', 'escada caracol', 'escada helicoidal', 'escada marinheiro', 'escada de tubo',
    ],
    obrigatorios: ['altura'],
    metrosSoltos: 'altura',
    perguntas: [
      { campo: 'altura', texto: 'Qual é a altura a vencer, do piso de baixo ao de cima, em metros?' },
    ],
    partes: ['caracol'],
    contavel: true,
  },
  {
    tipo: 'serralheria-alambrado',
    nome: 'Alambrado (cerca de tela)',
    palavras: [
      'alambrado', 'cerca de tela', 'cerca de alambrado', 'tela de alambrado', 'tela galvanizada', 'alambrado de quadra',
    ],
    obrigatorios: ['comprimento'],
    metrosSoltos: 'comprimento',
    perguntas: [
      { campo: 'comprimento', texto: 'Quantos metros de alambrado?' },
      { campo: 'altura', texto: 'Qual é a altura da tela, em metros?' },
    ],
    partes: ['portao'],
  },
  {
    tipo: 'esquadria-janela',
    nome: 'Janelas',
    palavras: [
      'janela', 'janelas', 'esquadria', 'esquadrias', 'janela de aluminio', 'janela de correr', 'janela de abrir', 'janela basculante', 'vitro', 'vitro basculante', 'janela maxim-ar', 'janela maxim ar', 'maxim-ar', 'maxim ar', 'janela pivotante', 'janela camarao', 'janela veneziana', 'janela de madeira', 'janela de ferro', 'janela de pvc', 'janela de vidro temperado', 'janela de blindex', 'troca de janela', 'trocar janela', 'trocar a janela', 'trocar as janelas', 'colocar janela',
    ],
    obrigatorios: ['largura'],
    metrosSoltos: 'largura',
    par: ['largura', 'altura'],
    parNaOrdem: true,
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura de cada janela, em metros?' },
      { campo: 'quantidade', texto: 'Quantas janelas?' },
    ],
    partes: ['modeloJanela', 'materialEsq', 'troca'],
    contavel: true,
  },
  {
    tipo: 'esquadria-porta',
    nome: 'Portas',
    palavras: [
      'porta', 'portas', 'porta de madeira', 'porta interna', 'porta externa', 'porta de entrada', 'porta de aluminio', 'porta de correr', 'porta camarao', 'porta sanfonada', 'porta pivotante', 'porta de vidro', 'porta de vidro temperado', 'porta de blindex', 'porta de ferro', 'porta de pvc', 'porta balcao', 'troca de porta', 'trocar porta', 'trocar a porta', 'trocar as portas', 'colocar porta',
    ],
    obrigatorios: ['quantidade'],
    par: ['altura', 'largura'],
    perguntas: [
      { campo: 'quantidade', texto: 'Quantas portas?' },
    ],
    partes: ['modeloPorta', 'materialEsq', 'externa', 'troca'],
    contavel: true,
  },
  // Vidraceiro (pedido do dono, 12/12/2026)
  {
    tipo: 'vidro-box',
    nome: 'Box de banheiro',
    palavras: [
      'box', 'boxes', 'box de vidro', 'box de banheiro', 'box temperado', 'box de canto', 'box de correr', 'box de abrir', 'box blindex', 'box ate o teto', 'box de vidro temperado',
    ],
    obrigatorios: ['largura'],
    metrosSoltos: 'largura',
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura do box, em metros?' },
    ],
    partes: ['modeloBox'],
    contavel: true,
  },
  {
    tipo: 'vidro-espelho',
    nome: 'Espelho',
    palavras: [
      'espelho', 'espelhos', 'espelho de banheiro', 'espelho de parede', 'espelho sob medida', 'espelho bisote', 'espelho bisotado', 'espelho lapidado', 'parede de espelho', 'espelho de academia',
    ],
    obrigatorios: ['largura'],
    metrosSoltos: 'largura',
    par: ['largura', 'altura'],
    parNaOrdem: true,
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura de cada espelho, em metros?' },
    ],
    partes: ['bisote'],
    contavel: true,
  },
  {
    tipo: 'vidro-sacada',
    nome: 'Envidraçamento de sacada',
    palavras: [
      'envidracamento', 'envidracamento de sacada', 'envidracamento de varanda', 'sacada de vidro', 'fechamento de sacada', 'fechar a sacada', 'fechar sacada', 'fechamento de varanda', 'varanda de vidro', 'cortina de vidro', 'vidro retratil',
    ],
    obrigatorios: ['comprimento'],
    metrosSoltos: 'comprimento',
    perguntas: [
      { campo: 'comprimento', texto: 'Quantos metros de sacada vão ser fechados?' },
    ],
    partes: ['vidroLaminado'],
  },
  {
    tipo: 'vidro-sob-medida',
    nome: 'Vidro sob medida',
    palavras: [
      'vidro', 'vidros', 'vidro sob medida', 'vidro temperado', 'vidro laminado', 'vidro comum', 'blindex', 'divisoria de vidro', 'parede de vidro', 'vitrine', 'vitrine de loja', 'tampo de vidro', 'prateleira de vidro', 'mesa de vidro', 'cobertura de vidro', 'telhado de vidro', 'pergolado de vidro', 'fachada de vidro', 'pele de vidro', 'vidracaria', 'servico de vidraceiro', 'vidraceiro',
    ],
    obrigatorios: ['largura', 'altura'],
    metrosSoltos: 'largura',
    par: ['largura', 'altura'],
    parNaOrdem: true,
    perguntas: [
      { campo: 'largura', texto: 'Qual é a largura de cada peça de vidro, em metros?' },
      { campo: 'altura', texto: 'E a altura (ou o fundo), em metros?' },
    ],
    partes: ['peca', 'tipoVidro'],
    contavel: true,
  },
  // Serviços avulsos de eletricista e de encanador. `contagens`: palavras que a frase conta ("10 tomadas", "2 chuveiros")
  // e o campo que recebe o número; a palavra contada também diz o tipo (ver acharTipo).
  {
    tipo: 'eletricista-instalacao',
    nome: 'Instalação elétrica nova',
    palavras: ['instalacao eletrica', 'eletricista', 'servico de eletricista', 'parte eletrica', 'eletrica nova', 'fazer a eletrica', 'instalacao eletrica nova'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [{ campo: 'area', texto: 'Qual é a área a instalar, em m²?' }],
  },
  {
    tipo: 'eletricista-fiacao',
    nome: 'Troca de fiação',
    palavras: ['troca de fiacao', 'trocar a fiacao', 'trocar fiacao', 'refazer a fiacao', 'fiacao velha', 'fiacao nova', 'trocar os fios', 'troca dos fios', 'troca da fiacao'],
    obrigatorios: ['area'],
    metrosSoltos: 'area',
    perguntas: [{ campo: 'area', texto: 'Qual é a área onde a fiação vai ser trocada, em m²?' }],
  },
  {
    tipo: 'eletricista-pontos',
    nome: 'Pontos de tomada, interruptor e luz',
    palavras: ['tomada', 'ponto de tomada', 'interruptor', 'ponto de luz', 'ponto eletrico', 'instalar tomada', 'trocar tomada'],
    obrigatorios: ['pontos'],
    perguntas: [{ campo: 'pontos', texto: 'Quantos pontos de tomada, interruptor ou luz?' }],
    contagens: [{ campo: 'pontos', palavras: ['tomada', 'tomadas', 'interruptor', 'interruptores', 'ponto de luz', 'pontos de luz', 'ponto de tomada', 'pontos de tomada', 'ponto eletrico', 'pontos eletricos'] }],
  },
  {
    tipo: 'eletricista-quadro',
    nome: 'Quadro de distribuição e disjuntores',
    palavras: ['quadro de luz', 'quadro de distribuicao', 'quadro eletrico', 'quadro de disjuntores', 'disjuntor', 'trocar o quadro'],
    obrigatorios: ['circuitos'],
    perguntas: [{ campo: 'circuitos', texto: 'Quantos circuitos (disjuntores) o quadro vai ter?' }],
    contagens: [{ campo: 'circuitos', palavras: ['circuito', 'circuitos', 'disjuntor', 'disjuntores'] }],
  },
  {
    tipo: 'eletricista-entrada',
    nome: 'Padrão de entrada de energia',
    palavras: ['padrao de entrada', 'padrao de energia', 'entrada de energia', 'poste padrao', 'padrao de luz', 'relogio de luz'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos padrões de entrada?' }],
  },
  {
    tipo: 'eletricista-chuveiro',
    nome: 'Chuveiro elétrico',
    palavras: ['chuveiro', 'chuveiro eletrico', 'instalar chuveiro', 'trocar chuveiro', 'ligar chuveiro', 'trocar o chuveiro', 'instalar o chuveiro'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos chuveiros?' }],
    contagens: [{ campo: 'quantidade', palavras: ['chuveiro', 'chuveiros'] }],
  },
  {
    tipo: 'eletricista-aterramento',
    nome: 'Aterramento',
    palavras: ['aterramento', 'fio terra', 'haste de aterramento', 'aterrar'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos aterramentos?' }],
  },
  {
    tipo: 'eletricista-spots',
    nome: 'Spots de LED',
    palavras: ['spot', 'spots de led', 'spot de led', 'spot embutido', 'iluminacao com spots'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos spots?' }],
    contagens: [{ campo: 'quantidade', palavras: ['spot', 'spots', 'spots de led'] }],
  },
  {
    tipo: 'eletricista-fita-led',
    nome: 'Fita LED',
    palavras: ['fita led', 'fita de led', 'sanca de led', 'iluminacao de led', 'perfil de led'],
    obrigatorios: ['comprimento'],
    perguntas: [{ campo: 'comprimento', texto: 'Quantos metros de fita LED?' }],
    contagens: [{ campo: 'comprimento', palavras: ['m de fita led', 'm de fita de led', 'm de fita'] }],
  },
  {
    tipo: 'eletricista-ventilador',
    nome: 'Ventilador de teto',
    palavras: ['ventilador de teto', 'ventilador', 'instalar ventilador'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos ventiladores de teto?' }],
    contagens: [{ campo: 'quantidade', palavras: ['ventilador', 'ventiladores', 'ventiladores de teto'] }],
  },
  {
    tipo: 'eletricista-ar',
    nome: 'Ponto de ar-condicionado',
    palavras: ['ar condicionado', 'ar-condicionado', 'ponto de ar condicionado', 'ponto de ar', 'split', 'instalar ar condicionado'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos pontos de ar-condicionado?' }],
    contagens: [{ campo: 'quantidade', palavras: ['ar condicionado', 'ares condicionados', 'pontos de ar condicionado', 'pontos de ar', 'ponto de ar', 'split', 'splits', 'aparelhos de ar'] }],
  },
  {
    tipo: 'eletricista-carro',
    nome: 'Tomada de carro elétrico',
    palavras: ['carro eletrico', 'tomada de carro eletrico', 'tomada para carro eletrico', 'carregador de carro', 'carregador veicular', 'wallbox'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantas tomadas de carro elétrico?' }],
  },
  {
    tipo: 'eletricista-infra',
    nome: 'Infra seca de interfone, câmera e rede',
    palavras: ['infra seca', 'infraestrutura seca', 'interfone', 'camera de seguranca', 'cameras de seguranca', 'ponto de rede', 'cabo de rede', 'rede de internet', 'cftv', 'tubulacao seca'],
    obrigatorios: ['pontos'],
    perguntas: [{ campo: 'pontos', texto: 'Quantos pontos de interfone, câmera ou rede?' }],
    contagens: [{ campo: 'pontos', palavras: ['interfone', 'interfones', 'camera', 'cameras', 'cameras de seguranca', 'ponto de rede', 'pontos de rede', 'ponto de camera', 'pontos de camera'] }],
  },
  {
    tipo: 'encanador-pontos',
    nome: 'Pontos de água e esgoto',
    palavras: ['encanador', 'servico de encanador', 'ponto de agua', 'agua quente', 'agua fria', 'ponto hidraulico', 'parte hidraulica', 'instalacao hidraulica', 'encanamento novo'],
    obrigatorios: ['pontos', 'quentes'],
    perguntas: [{ campo: 'pontos', texto: 'Quantos pontos de água e esgoto?' }, { campo: 'quentes', texto: 'Quantos pontos de água quente?' }],
    contagens: [{ campo: 'quentes', palavras: ['ponto de agua quente', 'pontos de agua quente'] }, { campo: 'pontos', palavras: ['ponto de agua', 'pontos de agua', 'ponto de agua fria', 'pontos de agua fria', 'ponto hidraulico', 'pontos hidraulicos'] }],
  },
  {
    tipo: 'encanador-esgoto',
    nome: 'Rede de esgoto',
    palavras: ['esgoto', 'rede de esgoto', 'cano de esgoto', 'ponto de esgoto', 'tubulacao de esgoto', 'ligacao de esgoto'],
    obrigatorios: ['comprimento'],
    perguntas: [{ campo: 'comprimento', texto: 'Quantos metros de cano de esgoto?' }],
    contagens: [{ campo: 'comprimento', palavras: ['m de cano de esgoto', 'm de esgoto', 'm de rede de esgoto', 'm de tubulacao de esgoto'] }],
  },
  {
    tipo: 'encanador-tubulacao',
    nome: 'Troca de tubulação',
    palavras: ['troca de tubulacao', 'trocar a tubulacao', 'trocar tubulacao', 'troca de encanamento', 'trocar o encanamento', 'trocar encanamento', 'encanamento velho', 'trocar os canos', 'troca dos canos'],
    obrigatorios: ['comprimento'],
    perguntas: [{ campo: 'comprimento', texto: 'Quantos metros de cano vão ser trocados?' }],
    contagens: [{ campo: 'comprimento', palavras: ['m de encanamento', 'm de cano', 'm de canos', 'm de tubulacao', 'm de tubo'] }],
  },
  {
    tipo: 'encanador-caixa-dagua',
    nome: "Instalação de caixa d'água",
    palavras: ["caixa d'agua", 'caixa dagua', 'caixa de agua', 'reservatorio de agua', "instalar caixa d'agua"],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: "Quantas caixas d'água?" }],
    contagens: [{ campo: 'quantidade', palavras: ["caixa d'agua", "caixas d'agua", 'caixa dagua', 'caixas dagua', 'caixa de agua', 'caixas de agua'] }],
  },
  {
    tipo: 'encanador-aquecedor',
    nome: 'Aquecedor a gás (de passagem)',
    palavras: ['aquecedor', 'aquecedor a gas', 'aquecedor de passagem', 'aquecedor de agua', 'aquecedor a gas de passagem'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos aquecedores?' }],
    contagens: [{ campo: 'quantidade', palavras: ['aquecedor', 'aquecedores'] }],
  },
  {
    tipo: 'encanador-solar',
    nome: 'Aquecedor solar',
    palavras: ['aquecedor solar', 'aquecimento solar', 'boiler', 'placa solar de agua'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos aquecedores solares?' }],
  },
  {
    tipo: 'encanador-vaso',
    nome: 'Vaso sanitário',
    palavras: ['vaso sanitario', 'instalar vaso', 'trocar vaso', 'trocar o vaso', 'instalar o vaso', 'privada'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos vasos sanitários?' }],
    contagens: [{ campo: 'quantidade', palavras: ['vaso', 'vasos', 'vaso sanitario', 'vasos sanitarios', 'privada', 'privadas'] }],
  },
  {
    tipo: 'encanador-pia',
    nome: 'Pia de cozinha',
    palavras: ['instalar pia', 'instalar a pia', 'trocar a pia', 'trocar pia', 'pia de cozinha', 'pia da cozinha'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantas pias?' }],
    contagens: [{ campo: 'quantidade', palavras: ['pia', 'pias'] }],
  },
  {
    tipo: 'encanador-tanque',
    nome: 'Tanque de lavar roupa',
    palavras: ['instalar tanque', 'instalar o tanque', 'trocar o tanque', 'trocar tanque', 'tanque de lavar roupa', 'tanque de roupa'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos tanques?' }],
    contagens: [{ campo: 'quantidade', palavras: ['tanque', 'tanques'] }],
  },
  {
    tipo: 'encanador-torneira',
    nome: 'Torneira',
    palavras: ['torneira', 'trocar torneira', 'instalar torneira', 'trocar a torneira', 'trocar as torneiras'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantas torneiras?' }],
    contagens: [{ campo: 'quantidade', palavras: ['torneira', 'torneiras'] }],
  },
  {
    tipo: 'encanador-vazamento',
    nome: 'Conserto de vazamento',
    palavras: ['vazamento', 'vazando', 'conserto de vazamento', 'consertar vazamento', 'arrumar vazamento'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantos vazamentos?' }],
    contagens: [{ campo: 'quantidade', palavras: ['vazamento', 'vazamentos'] }],
  },
  {
    tipo: 'encanador-caixa-gordura',
    nome: 'Caixa de gordura ou de inspeção',
    palavras: ['caixa de gordura', 'caixa de inspecao', 'caixa de passagem de esgoto'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantas caixas?' }],
    contagens: [{ campo: 'quantidade', palavras: ['caixa de gordura', 'caixas de gordura', 'caixa de inspecao', 'caixas de inspecao'] }],
  },
  {
    tipo: 'encanador-bomba',
    nome: 'Bomba ou pressurizador',
    palavras: ['pressurizador', "bomba d'agua", 'bomba dagua', 'bomba de agua', 'bomba de recalque', 'bomba para caixa'],
    obrigatorios: ['quantidade'],
    perguntas: [{ campo: 'quantidade', texto: 'Quantas bombas ou pressurizadores?' }],
    contagens: [{ campo: 'quantidade', palavras: ['pressurizador', 'pressurizadores', 'bomba', 'bombas'] }],
  },
  {
    tipo: 'encanador-gas',
    nome: 'Ponto de gás',
    palavras: ['ponto de gas', 'instalacao de gas', 'gas encanado', 'tubulacao de gas', 'cano de gas', 'ligar o gas'],
    obrigatorios: ['pontos'],
    perguntas: [{ campo: 'pontos', texto: 'Quantos pontos de gás?' }],
    contagens: [{ campo: 'pontos', palavras: ['ponto de gas', 'pontos de gas'] }],
  },
]);

/**
 * Tipos que a pessoa pode citar e que não têm modelo: vão para o modo livre.
 * `servicos` são sugestões de serviço para começar a lista do modo livre.
 * `comPalavra`: a palavra sozinha não tem modelo, mas junto de uma destas outras é um tipo que tem
 * ("reforma" com "banheiro" é a reforma de banheiro; com "cozinha", a reforma de cozinha). Vale o primeiro da lista.
 */
export const TIPOS_SEM_MODELO = Object.freeze([
  { nome: 'muro de arrimo', palavras: ['muro de arrimo', 'arrimo', 'muro de contencao', 'contencao'], servicos: ['arrimo'] },
  {
    nome: 'reforma',
    palavras: ['reforma', 'reformar'],
    servicos: [],
    comPalavra: [
      { tipo: 'reforma-banheiro', palavras: ['banheiro', 'lavabo', 'wc'] },
      { tipo: 'reforma-cozinha', palavras: ['cozinha'] },
      { tipo: 'apartamento-reforma', palavras: ['apartamento', 'apto'] },
    ],
  },
  // "serralheria" sozinha não diz a peça; com a peça na frase, é o modelo dela
  {
    nome: 'serralheria',
    palavras: ['serralheria', 'servico de serralheria', 'obra de serralheria'],
    servicos: ['serralheria-portao-grade', 'serralheria-grade', 'guarda-corpo', 'serralheria-corrimao'],
    comPalavra: [
      { tipo: 'serralheria-portao', palavras: ['portao', 'portoes', 'porta de enrolar'] },
      { tipo: 'serralheria-grade', palavras: ['grade', 'grades'] },
      { tipo: 'serralheria-guarda-corpo', palavras: ['guarda-corpo', 'guarda corpo', 'corrimao', 'parapeito'] },
      { tipo: 'serralheria-cobertura', palavras: ['cobertura', 'policarbonato', 'toldo'] },
      { tipo: 'serralheria-mezanino', palavras: ['mezanino'] },
      { tipo: 'serralheria-escada', palavras: ['escada'] },
      { tipo: 'serralheria-alambrado', palavras: ['alambrado', 'tela'] },
      { tipo: 'esquadria-janela', palavras: ['janela', 'janelas'] },
      { tipo: 'esquadria-porta', palavras: ['porta', 'portas'] },
    ],
  },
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
    ...(modelo.parNaOrdem ? { parNaOrdem: true } : {}),
    perguntas: (modelo.perguntas || []).map((p) => ({ ...p })),
    ...(modelo.medidas ? { medidas: copiarMedidas(modelo.medidas) } : {}),
    ...(Array.isArray(modelo.partes) ? { partes: [...modelo.partes] } : {}),
    ...(modelo.contavel ? { contavel: true } : {}),
    ...(Array.isArray(modelo.contagens) ? { contagens: modelo.contagens.map((c) => ({ campo: c.campo, palavras: [...(c.palavras || [])] })) } : {}),
  };
}

function copiarMedidas(medidas) {
  const copia = {};
  for (const [chave, valor] of Object.entries(medidas)) copia[chave] = valor && typeof valor === 'object' ? { ...valor } : valor;
  return copia;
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

// Tipos cujo valor inicial de banheiros é 0 (dados/modelos/<tipo>.json): "com banheiro" conta 1.
const TIPOS_SEM_BANHEIRO_INICIAL = new Set(['ampliacao', 'garagem', 'area-gourmet']);

// "2 banheiros", "1 cerca": palavra contada é parte da obra, não o tipo dela. Só conta o número inteiro solto que vem
// logo antes; medida não conta: "360 m2 casa", "12 por 30 casa", "12x30 sobrado", "12 x 30 muro" (frase ditada sem
// vírgula) continuam dizendo o tipo.
function ehContada(texto, posicao) {
  const antes = texto.slice(0, posicao);
  const m = /(?:^|\s)(\d+)\s*$/.exec(antes);
  if (!m) return false;
  const antesDoNumero = antes.slice(0, m.index + m[0].indexOf(m[1]));
  // O segundo número de um par de medidas ("12 por 30", "12 x 30") é medida, não conta a palavra.
  return !/\d\s*(?:x|×|\*|por)\s*$/.test(antesDoNumero);
}

// O ofício dito sozinho (serviço avulso): perde para o serviço que a frase cita.
const PALAVRAS_DO_OFICIO = new Set(['eletricista', 'servico de eletricista', 'encanador', 'servico de encanador']);

function acharTipo(texto, modelos) {
  let melhor = null;
  const lista = resumos(modelos);
  const comModelo = new Set();
  const tentar = (palavra, dono, contada = false) => {
    // A palavra passa pelo mesmo preparo da frase: "reforma de um banheiro" é lida como "reforma de 1 banheiro".
    const chave = prepararFrase(palavra);
    if (!chave) return;
    for (const posicao of posicoesDaPalavra(texto, chave)) {
      // "3 janelas", "2 portões": no tipo contável (a obra é a própria peça), o número conta as peças e o tipo vale
      if (!contada && ehContada(texto, posicao) && !dono.resumo?.contavel) continue;
      if (dono.resumo) comModelo.add(dono.resumo.tipo);
      // "eletricista" e "encanador" só dizem o ofício: o serviço citado na frase ganha ("eletricista para trocar o
      // chuveiro" é o chuveiro); sem outro serviço, vale o do ofício.
      const lugar = PALAVRAS_DO_OFICIO.has(chave) ? texto.length + posicao : posicao;
      if (!melhor || lugar < melhor.posicao || (lugar === melhor.posicao && chave.length > melhor.tamanho)) {
        melhor = { posicao: lugar, tamanho: chave.length, ...dono };
      }
    }
  };
  for (const resumo of lista) for (const palavra of resumo.palavras || []) tentar(palavra, { resumo, semModelo: null });
  // Serviço avulso: a palavra contada é o próprio serviço ("instalar 10 tomadas", "trocar 2 chuveiros").
  for (const resumo of lista) {
    for (const contagem of resumo.contagens || []) {
      for (const palavra of contagem.palavras || []) {
        if (posicoesDaPalavra(texto, prepararFrase(palavra)).some((posicao) => ehContada(texto, posicao))) tentar(palavra, { resumo, semModelo: null }, true);
      }
    }
  }
  for (const outro of TIPOS_SEM_MODELO) for (const palavra of outro.palavras) tentar(palavra, { resumo: null, semModelo: outro });

  // "reforma de 2 banheiros", "quero reformar o lavabo": a palavra que veio primeiro não tem modelo, mas a frase
  // fala da parte que tem. Só não vale quando a frase cita outro tipo de obra ("reforma da casa com 2 banheiros").
  for (const junto of melhor?.semModelo?.comPalavra || []) {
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
  + 'sitio fazenda chacara terreno lote quintal fundo fundos frente lado lados rua cidade bairro num numa volta redor esquina '
  // para quem é a obra (achado 13 da junção B: "do cliente" não é item da obra)
  + 'pro cliente clientes dono dona donos donas proprietario proprietaria patrao patroa morador moradora moradores '
  + 'familia senhor senhora seu sua dele dela deles delas'
).split(' '));
// Para quem ou onde é a obra, depois de na/da/do/pro/para o (reconferência da etapa B, achado 13): "na casa do
// cliente", "pro dono da casa", "do vizinho", "da minha sogra". Encadeado: "na casa da mãe do cliente".
const QUEM_OU_ONDE = '(?:(?:meu|minha|meus|minhas|nosso|nossa|seu|sua|esse|essa|este|esta|um|uma)\\s+)?'
  + '(?:casas?|clientes?|donos?|donas?|vizinh[oa]s?|familias?|proprietari[oa]s?|patra[oe]s?|patroas?|morador(?:a|es|as)?|'
  + 'inquilin[oa]s?|sogr[oa]s?|maes?|pais?|ti[oa]s?|irmaos?|irmas?|avos?|filh[oa]s?|primos?|primas?|amig[oa]s?|'
  + 'chefes?|senhor(?:a|es|as)?|parentes?|compadres?|comadres?)';
const DE_QUEM_E_A_OBRA = new RegExp(`\\b(?:na|no|nas|nos|da|do|das|dos|pro|pros|pra|pras|para\\s+(?:o|a|os|as|meu|minha))\\s+${QUEM_OU_ONDE}`
  + `(?:\\s+(?:de|da|do|das|dos)\\s+${QUEM_OU_ONDE})*\\b`, 'g');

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

// Locais que a obra vai ter com estes parâmetros (a regra `se` vale e `quantos` dá pelo menos 1).
function locaisAtivos(modelo, parametros) {
  if (!modelo) return new Set();
  try {
    return new Set(locaisDoModelo(modelo, variaveisDoModelo(parametros || {}, modelo)).map((local) => local.regra));
  } catch {
    return new Set((modelo.locais || []).map((local) => local.chave));
  }
}

// Palavras que o tipo escolhido já cobre: as dele, os rótulos dos campos, e os locais e os serviços das etapas que
// esta obra vai ter. Cômodo que a frase não pediu não conta: "portão" numa casa sem garagem continua "não entendi".
function vocabularioDoTipo(resumo, modelo, composicoes, parametros) {
  const conhecidas = new Set();
  const juntar = (texto) => palavrasDoTexto(texto).forEach((palavra) => conhecidas.add(palavra));
  for (const palavra of resumo?.palavras || []) juntar(palavra);
  // palavras que o tipo entende sem mudar a conta ("instalar", "no banheiro", "1000 litros" no serviço avulso)
  for (const palavra of modelo?.vocabulario || []) juntar(palavra);
  for (const campo of modelo?.campos || []) juntar(campo.rotulo);
  const ativos = locaisAtivos(modelo, parametros);
  for (const local of modelo?.locais || []) if (ativos.has(local.chave)) juntar(local.nome);
  for (const etapa of modelo?.etapas || []) {
    const chave = etapa?.servico;
    const onde = Array.isArray(etapa?.onde) ? etapa.onde : [etapa?.onde];
    if (typeof chave !== 'string' || !onde.some((local) => ativos.has(local))) continue;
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
  treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700,
  oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900, mil: 1000,
};
// Um número por extenso, inteiro: "doze", "vinte e cinco", "cento e vinte", "dois mil e quinhentos", "doze e meio".
// "um" e "uma" só entram depois de "e" ("vinte e um"); sozinhos são artigo ("uma casa").
const PALAVRAS_DE_NUMERO = Object.keys(POR_EXTENSO).sort((a, b) => b.length - a.length).join('|');
const NUMERO_POR_EXTENSO = new RegExp(
  `\\b(?:${PALAVRAS_DE_NUMERO})\\b(?:\\s+(?:e\\s+)?(?:${PALAVRAS_DE_NUMERO}|um|uma)\\b)*(?:\\s+e\\s+mei[oa]\\b)?`, 'g',
);

function valorPorExtenso(trecho) {
  const meio = /\se\s+mei[oa]$/.test(trecho);
  let total = 0;
  let atual = 0;
  for (const palavra of trecho.replace(/\s+e\s+mei[oa]$/, '').split(/\s+/)) {
    if (palavra === 'e') continue;
    const valor = palavra === 'um' || palavra === 'uma' ? 1 : POR_EXTENSO[palavra];
    if (valor === 1000) {
      total += (atual || 1) * 1000;
      atual = 0;
    } else atual += valor;
  }
  return total + atual + (meio ? 0.5 : 0);
}
const CONTAVEIS = 'quartos?|dormitorios?|suites?|banheiros?|lavabos?|pavimentos?|andar(?:es)?|reguas?|tabuas?|fios?|arames?|porteiras?|aguas?|cochos?|bretes?|vagas?|carros?|pessoas?|moradores?|janelas?|portas?|portao|portoes|grades?|escadas?|box|boxes|espelhos?';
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
  texto = texto.replace(NUMERO_POR_EXTENSO, (trecho) => String(valorPorExtenso(trecho)));
  texto = texto.replace(/(?<![\d.])(\d+)\s+e\s+mei[oa]\b/g, '$1.5');
  texto = texto.replace(new RegExp(`\\b(?:um|uma)\\s+(?=(?:${CONTAVEIS})\\b)`, 'g'), '1 ');
  return texto;
}

// O padrão dito só com a palavra, no fim da frase ("casa 8x10 alto").
const PADRAO_NO_FIM = [
  [/\b(?:simples|economica)\s*[.!]*$/, 'economico'],
  [/\b(?:alto|alta|luxo)\s*[.!]*$/, 'alto'],
  [/\b(?:medio|media)\s*[.!]*$/, 'medio'],
];
const NAO_E_PADRAO_NO_FIM = /\b(?:muros?|direito|tetos?|forros?|paredes?|telhados?|portao|portoes|cercas?|andar|tamanho|altura|area|terreno|lote|quintal|areia|brita|pedra)\s+(?:simples|economica|alto|alta|luxo|medio|media)\s*[.!]*$/;

// ───────────────────────── terreno ou construção ─────────────────────────

const MARCA_DO_TERRENO = /\b(?:terrenos?|lotes?|quintal|quintais)\b/g;
const MARCA_DA_CONSTRUCAO = /\b(?:construc(?:ao|oes)|construid[oa]s?|edificac(?:ao|oes)|edificad[oa]s?)\b/g;
// Medida do par: número maior que zero e sem sinal de menos ("0 x 0" e "-10 x 20" não são medida; ficam como não lidos,
// sem virar "10 x 20" em silêncio).
const N_DO_PAR = '(?<![-\u2212\\d.])(?!0+(?:\\.0+)?(?![\\d.]))(\\d+(?:\\.\\d+)?)';
const PAR_DE_MEDIDAS = new RegExp(`${N_DO_PAR}\\s*m?\\s*(?:\\bpor\\b|x)\\s*${N_DO_PAR}(?:\\s*m?\\s*(?:\\bpor\\b|x)\\s*${N_DO_PAR})?(?:\\s*m\\b)?`);

function ultimaPosicao(texto, padrao) {
  let posicao = -1;
  for (const achado of texto.matchAll(padrao)) posicao = achado.index;
  return posicao;
}

/**
 * De quem é a medida que a regra achou: 'terreno', 'construcao' ou null (a frase não diz).
 * Vale a palavra logo depois ("360 m² de terreno", "80 m² construídos") ou a mais perto antes, no mesmo pedaço da
 * frase e a até 5 palavras ("terreno de 12 x 30", "área construída de 80 m²", "num lote 15 x 25").
 * A conferência da IA (ia-validar.js) usa a mesma regra no pedaço inteiro (`palavras` = Infinity).
 * @param {RegExpExecArray} achado
 * @returns {'terreno'|'construcao'|null}
 */
export function marcaDaMedida(achado, palavras = 5) {
  const depois = achado.input.slice(achado.index + achado[0].length);
  if (/^\s*(?:m2\s+)?(?:de|do)\s+(?:terrenos?|lotes?|quintal)\b(?!\s+(?:de|com)\s+\d)/.test(depois)) return 'terreno';
  if (/^\s*(?:m2\s+)?(?:(?:de\s+)?(?:area\s+)?construid[oa]s?\b|(?:de|da)\s+(?:area\s+de\s+)?construcao\b)/.test(depois)) return 'construcao';
  const pedaco = achado.input.slice(0, achado.index).split(/[;,]|\.(?!\d)/).pop();
  const perto = pedaco.trim().split(/\s+/).slice(-palavras).join(' ');
  const terreno = ultimaPosicao(perto, MARCA_DO_TERRENO);
  const construcao = ultimaPosicao(perto, MARCA_DA_CONSTRUCAO);
  if (terreno < 0 && construcao < 0) return null;
  return terreno > construcao ? 'terreno' : 'construcao';
}

const areaDoPar = (par) => par.valores[0] * par.valores[1];
const duasCasas = (valor) => Number(Number(valor).toFixed(2));

/** Texto da medida para a tela: vírgula decimal, sem zeros sobrando ("12,5"). */
function textoDaMedida(valor) {
  return formatarQuantidade(Number(valor), 2);
}

/**
 * Põe as medidas lidas no terreno e na construção do tipo. O terreno nunca vira área construída.
 * - área em m² com marca de terreno vai para o terreno; a primeira sem essa marca é a área construída;
 * - par "A x B" com marca vai para o bloco da marca; um par com marca e outro sem: o sem marca é do outro bloco;
 * - dois pares sem marca: o maior é o terreno e o menor a construção, os dois presumidos (a tela pede para conferir);
 * - um par só, sem marca: em galpão é a construção; em casa e sobrado o app pergunta ("15 x 25 é o terreno ou a
 *   construção?"), a não ser que a resposta já tenha vindo, ou que a frase tenha dado a outra medida (aí o par é o
 *   terreno se for maior que a área construída, e a construção se não for, presumido);
 * - muro e cerca: só o par com marca de terreno é do terreno; o outro segue a regra de antes (`parDaObra`).
 * Altera `entendido`. Devolve as dúvidas, o que foi presumido e o par que segue a regra antiga.
 */
function encaixarMedidas(medidas, { entendido, areasLidas, pares, lados, resposta }) {
  const duvidas = [];
  const presumidas = {};
  const terreno = medidas.terreno ?? null;
  const construcao = medidas.construcao ?? null;
  const campoDaArea = construcao?.area ?? 'area';

  // "12 m de frente e 30 m de fundo" é um par como "12 x 30"
  if (terreno && Object.hasOwn(lados, 'largura') && Object.hasOwn(lados, 'comprimento') && entendido.largura !== undefined && entendido.comprimento !== undefined) {
    const marca = lados.largura ?? lados.comprimento ?? null;
    if (construcao || marca === 'terreno') {
      pares.unshift({ valores: [entendido.largura, entendido.comprimento], marca });
      delete entendido.largura;
      delete entendido.comprimento;
    }
  }

  for (const lida of areasLidas) {
    if (lida.marca === 'terreno' && terreno) {
      if (entendido[terreno.area] === undefined) entendido[terreno.area] = lida.valor;
    } else if (entendido[campoDaArea] === undefined) entendido[campoDaArea] = lida.valor;
  }

  const comMarca = (qual) => pares.find((par) => par.marca === qual) ?? null;
  const semMarca = pares.filter((par) => !par.marca);
  let doTerreno = terreno ? comMarca('terreno') : null;
  let daConstrucao = construcao ? comMarca('construcao') : null;
  let parDaObra = null;
  if (terreno && construcao) {
    if (!doTerreno && !daConstrucao && semMarca.length >= 2) {
      [doTerreno, daConstrucao] = semMarca.slice(0, 2).sort((a, b) => areaDoPar(b) - areaDoPar(a));
      presumidas.terreno = 'maior';
      presumidas.construcao = 'menor';
    } else if (!doTerreno && !daConstrucao && semMarca.length === 1) {
      const [so] = semMarca;
      const areaConstruida = Number(entendido[campoDaArea]) || 0;
      if (medidas.parSozinho === 'construcao' || resposta === 'construcao') daConstrucao = so;
      else if (resposta === 'terreno') doTerreno = so;
      else if (areaConstruida > 0) {
        if (areaDoPar(so) > areaConstruida) {
          doTerreno = so;
          presumidas.terreno = 'maior';
        } else {
          daConstrucao = so;
          presumidas.construcao = 'menor';
        }
      } else if (Number(entendido[terreno.area]) > 0) daConstrucao = so;
      else {
        const [largura, comprimento] = so.valores;
        duvidas.push({
          campo: 'terrenoOuConstrucao',
          largura,
          comprimento,
          area: duasCasas(largura * comprimento),
          texto: `${textoDaMedida(largura)} x ${textoDaMedida(comprimento)} é o terreno ou a construção?`,
          opcoes: [{ valor: 'terreno', rotulo: 'É o terreno' }, { valor: 'construcao', rotulo: 'É a construção' }],
        });
      }
    } else if (doTerreno && !daConstrucao && semMarca[0]) daConstrucao = semMarca[0];
    else if (daConstrucao && !doTerreno && semMarca[0]) doTerreno = semMarca[0];
  } else if (terreno) {
    parDaObra = semMarca[0] ?? comMarca('construcao');
  }

  if (doTerreno) {
    [entendido[terreno.largura], entendido[terreno.comprimento]] = doTerreno.valores;
    entendido[terreno.area] = duasCasas(areaDoPar(doTerreno));
  }
  if (daConstrucao) {
    [entendido[construcao.largura], entendido[construcao.comprimento]] = daConstrucao.valores;
    // casa e galpão: largura × comprimento é a área construída; sobrado: é o térreo (a área soma os andares)
    if (!construcao.andares && entendido[campoDaArea] === undefined) entendido[campoDaArea] = duasCasas(areaDoPar(daConstrucao));
  }
  return { duvidas, presumidas, parDaObra: parDaObra ? parDaObra.valores : null, naObra: Boolean(daConstrucao || parDaObra) };
}

// ───────────────────────── partes ditas por palavra ─────────────────────────

/**
 * Partes da obra que a frase liga por palavra, para o tipo que tem o campo em `partes`. A ordem conta: "varanda
 * gourmet" é a área gourmet, não a varanda. `valor`: o que a parte vale quando a palavra aparece.
 */
const PARTES_DA_FRASE = Object.freeze([
  // "sem churrasqueira" antes da área gourmet: a palavra "churrasqueira" sozinha liga a área gourmet da casa
  { campo: 'churrasqueira', padrao: /\bsem\s+churrasqueiras?\b/, valor: false },
  { campo: 'gourmet', padrao: /\b(?:area|espaco|varanda)\s+gourmet\b(?:\s+com\s+churrasqueiras?)?|\bchurrasqueiras?\b/, valor: true },
  // fogão a lenha e forno a lenha (casa, sobrado e área gourmet; pedido do dono, 13/12/2026)
  { campo: 'fogaoLenha', padrao: /\bsem\s+fog(?:ao|oes)\s+(?:a|de)\s+lenha\b/, valor: false },
  { campo: 'fogaoLenha', padrao: /\b(?:com\s+)?fog(?:ao|oes)\s+(?:a|de)\s+lenha\b|\bfog(?:ao|oes)\s+caipiras?\b/, valor: true },
  { campo: 'forno', padrao: /\bsem\s+forno(?:s|inho)?\s+(?:a|de)\s+(?:lenha|pizza|barro)\b/, valor: false },
  { campo: 'forno', padrao: /\b(?:com\s+)?forno(?:s|inho)?\s+(?:a|de)\s+(?:lenha|pizza|barro)\b/, valor: true },
  { campo: 'varanda', padrao: /\b(?:varandas?|alpendres?|sacadas?)\b/, valor: true },
  { campo: 'escritorio', padrao: /\b(?:escritorios?|home office)\b/, valor: true },
  { campo: 'closet', padrao: /\bclosets?\b/, valor: true },
  { campo: 'despensa', padrao: /\b(?:despensas?|dispensas?)\b/, valor: true },
  { campo: 'circulacao', padrao: /\b(?:corredor(?:es)?|circulacao|hall)\b/, valor: true },
  { campo: 'churrasqueira', padrao: /\bsem\s+churrasqueiras?\b/, valor: false },
  { campo: 'churrasqueira', padrao: /\b(?:com\s+)?churrasqueiras?\b/, valor: true },
  { campo: 'intertravado', padrao: /\b(?:intertravad[oa]s?|bloquetes?|pavers?)\b/, valor: true },
  { campo: 'intertravado', padrao: /\b(?:de\s+concreto|cimentad[oa])\b/, valor: false },
  { campo: 'terraco', padrao: /\b(?:terracos?|transitave(?:l|is))\b/, valor: true },
  { campo: 'comodo', padrao: /\bediculas?\b|\bcom\s+(?:quarto|comodo|deposito)\b/, valor: true },
  // prédio: o térreo de garagem (pilotis) e o elevador
  { campo: 'garagemTerreo', padrao: /\b(?:com\s+)?(?:garagem|garagens|pilotis|estacionamento)(?:\s+(?:no|em)\s+(?:baixo|terreo))?\b/, valor: true },
  { campo: 'elevador', padrao: /\bsem\s+elevador(?:es)?\b/, valor: false },
  { campo: 'elevador', padrao: /\b(?:com\s+)?elevador(?:es)?\b/, valor: true },
  // chalé: o mezanino, o jeito das paredes (alvenaria, madeira ou metálica), o vidro da fachada e a varanda
  { campo: 'mezanino', padrao: /\bsem\s+mezaninos?\b/, valor: false },
  { campo: 'mezanino', padrao: /\b(?:com\s+)?mezaninos?\b/, valor: true },
  { campo: 'metalico', padrao: /\b(?:metalic[oa]s?|(?:de|em)\s+(?:aco|ferro|metal|metalon)|metalon)\b/, valor: true },
  { campo: 'madeira', padrao: /\b(?:de|em)\s+alvenaria\b|\balvenaria\b/, valor: false },
  { campo: 'madeira', padrao: /\b(?:de|em|com\s+paredes?\s+de)\s+madeira\b|\bmadeira\b/, valor: true },
  { campo: 'vidro', padrao: /\b(?:(?:fachadas?|paredes?)\s+)?(?:de|em|com)\s+vidros?\b|\bvidros?\b/, valor: 50 },
  // serralheria: como o portão abre, de que é feito e o motor (o primeiro que casa vale)
  { campo: 'modeloPortao', padrao: /\b(?:porta\s+de\s+(?:aco\s+de\s+)?enrolar|de\s+enrolar)\b/, valor: 5 },
  { campo: 'modeloPortao', padrao: /\bseccion(?:ad[oa]s?|al)\b/, valor: 4 },
  { campo: 'modeloPortao', padrao: /\bbasculantes?\b/, valor: 3 },
  { campo: 'modeloPortao', padrao: /\bde\s+abrir\b|\bsocial\b|\bde\s+(?:duas|2)\s+folhas\b/, valor: 2 },
  { campo: 'modeloPortao', padrao: /\bde\s+correr\b|\bdeslizantes?\b/, valor: 1 },
  { campo: 'materialPortao', padrao: /\b(?:de|em)\s+aluminio\b/, valor: 3 },
  { campo: 'materialPortao', padrao: /\b(?:de\s+)?chapas?\b|\bfechad[oa]s?\b|\blambril\b/, valor: 2 },
  { campo: 'materialPortao', padrao: /\b(?:de\s+)?grades?\b|\bvazad[oa]s?\b/, valor: 1 },
  { campo: 'automatico', padrao: /\bsem\s+motor\b|\bmanual\b/, valor: false },
  { campo: 'automatico', padrao: /\bautomatic[oa]s?\b|\beletronic[oa]s?\b|\bautomatizad[oa]s?\b|\bcom\s+motor\b|\bmotorizad[oa]s?\b/, valor: true },
  { campo: 'trabalhada', padrao: /\btrabalhad[ao]s?\b|\bcom\s+desenhos?\b/, valor: true },
  { campo: 'soCorrimao', padrao: /\b(?:so\s+(?:o\s+)?)?corrima(?:o|os|oes)\b(?!.*\bguarda[\s-]corpo)/, valor: true },
  { campo: 'materialGc', padrao: /\b(?:de\s+|em\s+)?inox\b/, valor: 2 },
  { campo: 'materialGc', padrao: /\b(?:de|em)\s+aluminio\b/, valor: 3 },
  { campo: 'materialGc', padrao: /\b(?:de|em)\s+vidro\b|\bvidros?\b|\bblindex\b/, valor: 4 },
  { campo: 'materialGc', padrao: /\b(?:de|em)\s+(?:ferro|aco)\b/, valor: 1 },
  { campo: 'telha', padrao: /\btelhas?\s+(?:metalicas?|termicas?|sanduiches?|de\s+zinco|de\s+aco)\b|\bzinco\b/, valor: 2 },
  { campo: 'telha', padrao: /\bpolicarbonatos?\b/, valor: 1 },
  { campo: 'calha', padrao: /\bsem\s+calhas?\b/, valor: false },
  { campo: 'calha', padrao: /\bcom\s+calhas?\b/, valor: true },
  { campo: 'pisoMezanino', padrao: /\bchapa\s+xadrez\b|\bpiso\s+de\s+chapa\b/, valor: 2 },
  { campo: 'pisoMezanino', padrao: /\b(?:piso\s+de\s+)?madeira\b/, valor: 3 },
  { campo: 'pisoMezanino', padrao: /\bplacas?\s+cimenticias?\b|\blaje\s+seca\b/, valor: 1 },
  { campo: 'escada', padrao: /\bsem\s+escadas?\b/, valor: false },
  { campo: 'escada', padrao: /\bcom\s+escadas?\b/, valor: true },
  { campo: 'caracol', padrao: /\bcaracol\b|\bhelicoidal\b/, valor: true },
  { campo: 'portao', padrao: /\bcom\s+port(?:ao|aozinho|ao\s+de\s+tela)\b/, valor: true },
  // esquadrias: como abre e de que é feita
  { campo: 'modeloJanela', padrao: /\bvenezianas?\b/, valor: 7 },
  { campo: 'modeloJanela', padrao: /\bcamarao\b|\bsanfonad[ao]s?\b/, valor: 6 },
  { campo: 'modeloJanela', padrao: /\bpivotantes?\b/, valor: 5 },
  { campo: 'modeloJanela', padrao: /\bmaxim[\s-]?ar\b/, valor: 4 },
  { campo: 'modeloJanela', padrao: /\bbasculantes?\b|\bvitros?\b/, valor: 3 },
  { campo: 'modeloJanela', padrao: /\bde\s+abrir\b/, valor: 2 },
  { campo: 'modeloJanela', padrao: /\bde\s+correr\b/, valor: 1 },
  { campo: 'modeloPorta', padrao: /\bcamarao\b|\bsanfonad[ao]s?\b/, valor: 3 },
  { campo: 'modeloPorta', padrao: /\bpivotantes?\b/, valor: 4 },
  { campo: 'modeloPorta', padrao: /\bde\s+correr\b/, valor: 2 },
  { campo: 'modeloPorta', padrao: /\bde\s+abrir\b/, valor: 1 },
  { campo: 'materialEsq', padrao: /\b(?:de\s+)?vidro\s+temperado\b|\btemperad[oa]s?\b|\bblindex\b|\bde\s+vidro\b/, valor: 5 },
  { campo: 'materialEsq', padrao: /\b(?:de\s+|em\s+)?pvc\b/, valor: 4 },
  { campo: 'materialEsq', padrao: /\b(?:de\s+|em\s+)?madeira\b/, valor: 3 },
  { campo: 'materialEsq', padrao: /\b(?:de|em)\s+(?:ferro|aco)\b/, valor: 2 },
  { campo: 'materialEsq', padrao: /\b(?:de\s+|em\s+)?aluminio\b/, valor: 1 },
  { campo: 'externa', padrao: /\bintern[ao]s?\b/, valor: false },
  { campo: 'externa', padrao: /\b(?:de\s+)?entrada\b|\bextern[ao]s?\b|\bde\s+fora\b|\b(?:dos|de)\s+fundos\b|\bda\s+frente\b/, valor: true },
  { campo: 'troca', padrao: /\btroca(?:r)?\b|\bsubstituir\b|\bsubstituicao\b/, valor: true },
  // vidraceiro: box, espelho, sacada e a peça sob medida
  { campo: 'modeloBox', padrao: /\bde\s+canto\b|\bem\s+l\b/, valor: 3 },
  { campo: 'modeloBox', padrao: /\bde\s+abrir\b|\bpivotantes?\b/, valor: 2 },
  { campo: 'modeloBox', padrao: /\bde\s+correr\b/, valor: 1 },
  { campo: 'bisote', padrao: /\bbisot(?:e|ad[oa])s?\b|\blapidad[oa]s?\b/, valor: true },
  { campo: 'vidroLaminado', padrao: /\blaminad[oa]s?\b|\bde\s+seguranca\b/, valor: true },
  { campo: 'peca', padrao: /\bfachadas?\b|\bpele\s+de\s+vidro\b/, valor: 5 },
  { campo: 'peca', padrao: /\bcobertura\b|\btelhado\b|\bpergolado\b/, valor: 4 },
  { campo: 'peca', padrao: /\btampos?\b|\bprateleiras?\b|\bmesa\b/, valor: 3 },
  { campo: 'peca', padrao: /\bvitrines?\b/, valor: 2 },
  { campo: 'peca', padrao: /\bdivisorias?\b|\bparede\s+de\s+vidro\b/, valor: 1 },
  { campo: 'tipoVidro', padrao: /\blaminad[oa]s?\b/, valor: 3 },
  { campo: 'tipoVidro', padrao: /\btemperad[oa]s?\b|\bblindex\b/, valor: 2 },
  { campo: 'tipoVidro', padrao: /\bvidros?\s+comu(?:m|ns)\b/, valor: 1 },
]);

/**
 * Lê as partes da obra (cômodos da casa, vagas, piso intertravado, terraço...) e põe em `entendido`. Tira da frase o
 * trecho que usou. Só lê a parte que o tipo tem.
 * @param {Set<string>} partes
 * @param {{resumo: object|null, entendido: object, tirar: Function, descartar: Function, suitesLidas: number,
 *   lavabosLidos: number}} contexto
 */
function lerPartes(partes, { resumo, entendido, tirar, descartar, suitesLidas, lavabosLidos }) {
  if (!partes.size) return;
  if (partes.has('suites') && suitesLidas > 0) entendido.suites = suitesLidas;
  if (partes.has('lavabos') && lavabosLidos > 0) entendido.lavabos = lavabosLidos;
  if (partes.has('vagas')) {
    const vagas = (m) => {
      entendido.vagas = Number(m[1]);
    };
    const lida = tirar(/\bgaragem(?:\s+coberta)?\s+(?:para|pra|de|com)\s+(\d+)\s*(?:carros?|vagas?|veiculos?|automoveis?)\b/, vagas)
      || tirar(/(\d+)\s*vagas?(?:\s+de\s+garagem)?(?:\s+cobertas?)?\b/, vagas)
      || tirar(/(\d+)\s*carros?\b/, vagas)
      || tirar(/\bgaragem\s+dupla\b/, () => {
        entendido.vagas = 2;
      });
    // "casa com garagem": uma vaga. No tipo garagem, a palavra é o próprio tipo (a vaga vem do valor inicial).
    if (!lida && !(resumo?.palavras || []).includes('garagem')) {
      tirar(/\bgaragem(?:\s+coberta)?\b/, () => {
        entendido.vagas = 1;
      });
    }
  }
  for (const { campo, padrao, valor } of PARTES_DA_FRASE) {
    if (!partes.has(campo) || entendido[campo] !== undefined) continue;
    if (tirar(padrao, () => {
      entendido[campo] = valor;
    })) descartar(new RegExp(padrao.source, 'g'));
  }
  // "quero um fogão a lenha", "forno a lenha": na área gourmet (que já vem com a churrasqueira), quem pede só o fogão
  // ou o forno não pediu a churrasqueira
  if (resumo?.tipo === 'area-gourmet' && partes.has('churrasqueira') && entendido.churrasqueira === undefined
    && (entendido.fogaoLenha === true || entendido.forno === true)) entendido.churrasqueira = false;
}

function nomeSugerido(resumo, p) {
  if (!resumo) return '';
  const numero = (valor) => String(Number(Number(valor).toFixed(2))).replace('.', ',');
  const porLados = (resumo.perguntas || []).some((pergunta) => pergunta.campo === 'largura');
  if (p.pessoas) return `${resumo.nome} para ${numero(p.pessoas)} ${Number(p.pessoas) === 1 ? 'pessoa' : 'pessoas'}`;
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
 * @param {{tipo?: string, respostas?: {terrenoOuConstrucao?: 'terreno'|'construcao'}}} [opcoes]
 *   tipo: o tipo que a pessoa escolheu na tela (as medidas são lidas como desse tipo).
 *   respostas.terrenoOuConstrucao: a resposta da pergunta "15 x 25 é o terreno ou a construção?".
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
 *   duvidas: Array<{campo: 'terrenoOuConstrucao', largura: number, comprimento: number, area: number, texto: string,
 *     opcoes: Array<{valor: 'terreno'|'construcao', rotulo: string}>}>,
 *   medidasPresumidas: Record<string, 'maior'|'menor'|'perimetro'>,
 *   doTerreno: number[],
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
 *   { campo: 'naoEntendido', trechos, servicos }. Com dúvida de terreno ou construção, a primeira é a dúvida.
 *   duvidas: o par "A x B" que a frase não disse se é do terreno ou da construção (casa e sobrado). Enquanto não há
 *   resposta, o par não entra em campo nenhum: o terreno nunca vira área construída.
 *   medidasPresumidas: { terreno: 'maior', construcao: 'menor' } quando a frase trouxe dois pares sem dizer qual é qual;
 *   { comprimento: 'perimetro' } quando o comprimento do muro ou da cerca veio do perímetro do terreno.
 *   doTerreno: os números que a leitura deu ao terreno (lados, área e a conta dos lados). No tipo com bloco de terreno
 *   eles estão nos campos do terreno; no tipo sem bloco (piscina, calçada, laje, reformas, curral, fossa) não entram em
 *   campo nenhum: o terreno nunca vira área, largura nem comprimento da obra. A conferência da IA usa a lista para não
 *   deixar um número do terreno virar medida da obra.
 */
export function interpretar(frase, modelos, composicoes, opcoes = {}) {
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
  // Tipo trocado à mão na tela: as medidas são lidas como desse tipo (o terreno continua terreno).
  const forcado = typeof opcoes?.tipo === 'string' ? resumos(modelos).find((r) => r.tipo === opcoes.tipo) ?? null : null;
  let resumo = forcado ?? achado?.resumo ?? null;
  const semModelo = achado?.semModelo ?? null;
  const resposta = ['terreno', 'construcao'].includes(opcoes?.respostas?.terrenoOuConstrucao) ? opcoes.respostas.terrenoOuConstrucao : null;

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

  // "3 metros de bancada", "bancada de 2,5 m": o comprimento da bancada, no tipo que tem a parte
  if ((resumo?.partes || []).includes('bancada')) {
    tirar(new RegExp(`${N}\\s*m\\s+de\\s+bancada\\b|\\bbancada(?:\\s+de\\s+granito)?\\s+(?:de|com)\\s+${N}\\s*m\\b(?!2)`), (m) => {
      entendido.bancada = numero(m[1] ?? m[2]);
    });
  }

  // largura e comprimento ditos assim; em tipo com terreno, guarda de quem é a medida
  // Tipo sem bloco de terreno (piscina, calçada, laje, reformas, curral, fossa, ou ainda sem tipo): o que a frase marca
  // como do terreno ("lote com 10 m de frente") não entra em campo nenhum. O terreno nunca vira a medida da obra.
  const semTerreno = !resumo?.medidas?.terreno;
  const doTerreno = [];
  const lados = {};
  const valoresDosLados = {};
  const LADO_LARGURA = `${N}(?:\\s*m)?\\s+de\\s+(?:largura|frente)\\b`;
  const LADO_COMPRIMENTO = `${N}(?:\\s*m)?\\s+de\\s+(?:comprimento|fundos?|extensao)\\b`;
  // "lote com 12 de frente e 30 de fundo": os dois lados juntos são um par; a marca de um vale para o outro.
  const ladosJuntos = new RegExp(`${LADO_LARGURA}\\s*(?:,|e|por|x)?\\s*${LADO_COMPRIMENTO}|${LADO_COMPRIMENTO}\\s*(?:,|e|por|x)?\\s*${LADO_LARGURA}`).test(estado.texto);
  tirar(new RegExp(LADO_LARGURA), (m) => {
    lados.largura = marcaDaMedida(m);
    valoresDosLados.largura = numero(m[1]);
  });
  tirar(new RegExp(LADO_COMPRIMENTO), (m) => {
    lados.comprimento = marcaDaMedida(m);
    valoresDosLados.comprimento = numero(m[1]);
  });
  const marcaDosLados = ladosJuntos ? (lados.largura ?? lados.comprimento ?? null) : null;
  const ladosDoTerreno = [];
  for (const [lado, valor] of Object.entries(valoresDosLados)) {
    if (semTerreno && (lados[lado] ?? marcaDosLados) === 'terreno') ladosDoTerreno.push(valor);
    else entendido[lado] = valor;
  }
  doTerreno.push(...ladosDoTerreno);
  if (ladosDoTerreno.length === 2) doTerreno.push(duasCasas(ladosDoTerreno[0] * ladosDoTerreno[1]));

  // área e medidas "A por B" ou "A x B"
  // Cada medida guarda a marca de terreno ou de construção. Tipo com terreno (casa, sobrado, galpão, muro, cerca,
  // garagem, área gourmet, ampliação): cada uma vai para o seu bloco (encaixarMedidas). Tipo sem terreno: vale a
  // primeira medida que não é do terreno; a do terreno não entra em área, largura nem comprimento.
  const comMedidas = Boolean(resumo?.medidas);
  const areasLidas = [];
  const pares = [];
  let par = null;
  while (areasLidas.length < 3 && tirar(new RegExp(`${N}\\s*m2\\b`), (m) => {
    areasLidas.push({ valor: numero(m[1]), marca: marcaDaMedida(m) });
  }));
  while (pares.length < 3 && tirar(PAR_DE_MEDIDAS, (m) => {
    pares.push({ valores: [numero(m[1]), numero(m[2])], marca: marcaDaMedida(m), altura: m[3] === undefined ? undefined : numero(m[3]) });
  }));
  if (comMedidas) {
    for (const lido of pares) if (lido.altura !== undefined && entendido.altura === undefined) entendido.altura = lido.altura;
  } else {
    for (const lida of areasLidas) {
      if (lida.marca === 'terreno') doTerreno.push(lida.valor);
      else if (entendido.area === undefined) entendido.area = lida.valor;
    }
    for (const lido of pares) {
      if (lido.marca === 'terreno') doTerreno.push(...lido.valores, duasCasas(areaDoPar(lido)));
      else if (!par) {
        par = lido.valores;
        if (lido.altura !== undefined && entendido.altura === undefined) entendido.altura = lido.altura;
      }
    }
  }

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
  // "3 quartos, 1 suíte" e "3 quartos (1 suíte)", do jeito do anúncio de imóvel: são 3 quartos ao todo
  const comoAnuncio = /\b\d+\s*(?:quartos?|dormitorios?)\s*(?:,|\()\s*\d+\s*suites?\b/.test(estado.texto);
  contar('quartos?|dormitorios?', 'quartos');
  // "2 quartos e 1 suíte" são 3 quartos; "3 quartos sendo 1 suíte" e o jeito do anúncio continuam 3. Cada suíte
  // tem banheiro.
  const suiteDentro = comoAnuncio || /\bsendo\s+\d+\s*suites?\b/.test(estado.texto);
  let suitesLidas = 0;
  tirar(/(\d+)\s*suites?\b/, (m) => {
    if (!suiteDentro || entendido.quartos === undefined) entendido.quartos = (Number(entendido.quartos) || 0) + Number(m[1]);
    entendido.banheiros = (Number(entendido.banheiros) || 0) + Number(m[1]);
    suitesLidas += Number(m[1]);
  });
  // lavabo continua somando nos banheiros; no tipo que tem a parte "lavabos", também vira o cômodo lavabo
  const lavabosContados = [...estado.texto.matchAll(/(\d+)\s*lavabos?\b/g)].reduce((total, m) => total + Number(m[1]), 0);
  const lavabosLidos = lavabosContados || (/\blavabos?\b/.test(estado.texto) ? 1 : 0);
  contar('banheiros?|lavabos?|wc', 'banheiros', true);
  // no jeito do anúncio, os banheiros ditos já contam o da suíte ("3 quartos, 1 suíte, 2 banheiros": 2 banheiros)
  const banheirosDitos = contados.filter((c) => c.campo === 'banheiros' && /banheir|wc/.test(c.texto)).reduce((t, c) => t + (Number(c.texto.match(/\d+/)?.[0]) || 0), 0);
  if (comoAnuncio && suitesLidas > 0 && banheirosDitos > 0) {
    entendido.banheiros = Math.max(banheirosDitos, suitesLidas) + (Number(entendido.banheiros) - suitesLidas - banheirosDitos);
  }
  // Nos tipos em que o banheiro só existe se a pessoa disser (ampliação, garagem ou edícula, área gourmet), "com
  // banheiro" e "com lavabo" sem número são 1: a obra não sai sem as louças e os pontos de água.
  if (entendido.banheiros === undefined && TIPOS_SEM_BANHEIRO_INICIAL.has(resumo?.tipo)) {
    tirar(/\b(?:com|e|mais)\s+(?:1\s+)?(?:banheiros?|lavabos?|wc)\b/, () => {
      entendido.banheiros = 1;
    });
  }
  // Serviço avulso: as contagens do tipo ("10 tomadas e 4 interruptores" são 14 pontos; "12 m de fita led"), na ordem
  // do modelo, antes das contagens gerais e dos metros soltos.
  for (const contagem of resumo?.contagens || []) {
    const nomes = [...new Set((contagem.palavras || []).map((p) => paraExpressao(prepararFrase(p))).filter(Boolean))]
      .sort((a, b) => b.length - a.length).join('|');
    if (!nomes) continue;
    const padrao = new RegExp(`(?<![\\d.])${N}\\s*(?:${nomes})(?![a-z0-9])`);
    let lidas = 0;
    while (lidas < 10 && tirar(padrao, (m) => {
      entendido[contagem.campo] = (Number(entendido[contagem.campo]) || 0) + Number(m[1]);
      contados.push({ campo: contagem.campo, texto: m[0] });
    })) lidas += 1;
  }
  contar('pessoas?|moradores?', 'pessoas');
  // prédio: "2 apartamentos por andar" e "8 apartamentos" (ao todo)
  if ((resumo?.palavras || []).includes('predio')) {
    tirar(/(\d+)\s*(?:apartamentos?|aptos?|unidades)\s+(?:por|em\s+cada|cada)\s+(?:andar|pavimento)\b/, (m) => {
      entendido.aptosPorAndar = Number(m[1]);
    });
    contar('apartamentos?|aptos?|unidades', 'apartamentos');
  }
  // peças da serralheria, das esquadrias e do vidraceiro: "3 janelas", "2 portões", "4 grades"
  if (resumo?.contavel) contar('janelas?|portas?|portao|portoes|grades?|escadas?|box|boxes|espelhos?|pecas?|unidades?', 'quantidade');
  contar('pavimentos?|andar(?:es)?', 'pavimentos');
  contar('reguas?|tabuas?', 'reguas');
  contar('fios?|arames?', 'fios');
  contar('porteiras?', 'porteiras');
  contar('aguas?', 'aguas');
  if (entendido.porteiras === undefined && /\bporteiras?\b/.test(estado.texto) && resumo?.tipo === 'cerca') entendido.porteiras = 1;

  // metros soltos: o primeiro é o comprimento; em muro, o segundo é a altura
  const soltos = [];
  const marcasDosSoltos = [];
  while (soltos.length < 3 && tirar(new RegExp(`${N}\\s*(km|m)\\b`), (m) => {
    const valor = numero(m[1]) * (m[2] === 'km' ? 1000 : 1);
    const marca = marcaDaMedida(m);
    // "terreno de 300 metros", em tipo sem terreno: não vira a área nem o comprimento da obra
    if (semTerreno && marca === 'terreno') {
      doTerreno.push(valor);
      return;
    }
    soltos.push(valor);
    marcasDosSoltos.push(marca);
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
  // "sobrado 2 andares 6 x 10 alto", "casa 8x10 simples": a palavra do padrão sozinha no FIM da frase (conferência do
  // Painel da obra, 06/12/2026). "muro alto", "pé-direito alto" e "telhado alto" não são padrão; no muro e na cerca
  // o "alto" do fim é a altura.
  if (entendido.padrao === undefined && !NAO_E_PADRAO_NO_FIM.test(inteira) && !['muro', 'cerca'].includes(resumo?.tipo)) {
    for (const [padrao, valor] of PADRAO_NO_FIM) {
      if (padrao.test(inteira)) {
        entendido.padrao = valor;
        descartar(padrao);
        break;
      }
    }
  }

  // palavras soltas
  if (/\bfarpad[oa]s?\b/.test(inteira)) entendido.farpado = true;
  if (/\beucaliptos?\b/.test(inteira)) entendido.material = 'eucalipto';
  if (/\b(?:troca|trocar|substituir|refazer|reforma|reformar)\b/.test(inteira) && resumo?.tipo === 'cobertura') entendido.troca = true;
  // "térreo" diz casa de um andar; no prédio é o andar de baixo ("garagem no térreo")
  if (entendido.pavimentos === undefined && /\bterre[ao]\b/.test(inteira) && resumo?.tipo !== 'predio') entendido.pavimentos = 1;

  // casa com mais de um andar é sobrado
  if (!forcado && resumo?.tipo === 'casa-terrea' && Number(entendido.pavimentos) >= 2) {
    resumo = resumos(modelos).find((r) => r.tipo === 'sobrado') ?? resumo;
  }
  if (resumo?.tipo === 'casa-terrea') delete entendido.pavimentos;

  // partes ditas por palavra: só no tipo que tem a parte; nos outros, a palavra fica como "não entendi"
  lerPartes(new Set(resumo?.partes || []), { resumo, entendido, tirar, descartar, suitesLidas, lavabosLidos });

  // terreno e construção: cada medida no seu bloco (o terreno nunca vira área construída)
  const medidas = comMedidas ? resumo.medidas : null;
  let duvidas = [];
  const medidasPresumidas = {};
  let parNaObra = false;
  if (medidas) {
    // "terreno de 300 metros", em tipo medido por área, é a área do terreno
    if (medidas.terreno && resumo.metrosSoltos === 'area') {
      for (let i = 0; i < soltos.length; i += 1) {
        if (marcasDosSoltos[i] !== 'terreno') continue;
        areasLidas.push({ valor: soltos[i], marca: 'terreno' });
        soltos.splice(i, 1);
        marcasDosSoltos.splice(i, 1);
        i -= 1;
      }
    }
    const encaixe = encaixarMedidas(medidas, { entendido, areasLidas, pares, lados, resposta });
    duvidas = encaixe.duvidas;
    Object.assign(medidasPresumidas, encaixe.presumidas);
    par = encaixe.parDaObra;
    parNaObra = encaixe.naObra || duvidas.length > 0;
    if (medidas.terreno) {
      for (const campo of Object.values(medidas.terreno)) if (typeof entendido[campo] === 'number') doTerreno.push(entendido[campo]);
    }
  }

  // encaixa o par de medidas e os metros soltos nos campos do tipo
  if (par) {
    if (resumo?.par && resumo.parNaOrdem) {
      // portão, grade e janela: "largura x altura", na ordem dita (o portão social é mais alto que largo)
      entendido[resumo.par[0]] = par[0];
      if (entendido[resumo.par[1]] === undefined) entendido[resumo.par[1]] = par[1];
    } else if (resumo?.par) {
      entendido[resumo.par[0]] = Math.max(par[0], par[1]);
      if (entendido[resumo.par[1]] === undefined) entendido[resumo.par[1]] = Math.min(par[0], par[1]);
    } else {
      [entendido.largura, entendido.comprimento] = par;
      if (entendido.area === undefined) entendido.area = Number((par[0] * par[1]).toFixed(2));
    }
  }
  if (soltos.length && !par && !parNaObra) {
    // "casa de 80 metros": em tipo medido por área, metro dito sozinho é a área
    // "escada metálica de 3 m", "portão de 3 metros": no tipo medido por outro campo (a altura da escada, a largura do
    // portão), o metro dito sozinho é esse campo
    const campoDoSolto = ['altura', 'largura'].includes(resumo?.metrosSoltos) ? resumo.metrosSoltos : null;
    if (campoDoSolto && entendido[campoDoSolto] === undefined) entendido[campoDoSolto] = soltos.shift();
    else if (resumo?.metrosSoltos === 'area' && entendido.area === undefined && entendido.largura === undefined && entendido.comprimento === undefined) {
      entendido.area = soltos.shift();
    } else if (entendido.comprimento === undefined) entendido.comprimento = soltos.shift();
  }
  if (soltos.length && resumo?.tipo === 'muro' && entendido.altura === undefined) entendido.altura = soltos.shift();
  if (entendido.area === undefined && entendido.largura > 0 && entendido.comprimento > 0 && !resumo?.par) {
    entendido.area = Number((entendido.largura * entendido.comprimento).toFixed(2));
  }
  // muro e cerca em volta do terreno: o perímetro do terreno é o comprimento sugerido (presumido, a tela pede para conferir)
  if (medidas?.perimetro && medidas.terreno && entendido[medidas.perimetro] === undefined
    && entendido[medidas.terreno.largura] > 0 && entendido[medidas.terreno.comprimento] > 0) {
    entendido[medidas.perimetro] = duasCasas(2 * (entendido[medidas.terreno.largura] + entendido[medidas.terreno.comprimento]));
    medidasPresumidas[medidas.perimetro] = 'perimetro';
  }

  const modelo = listaDeModelos(modelos).find((m) => m.tipo === resumo?.tipo) ?? null;
  // "galpão com 8 metros de altura": no tipo que não tem o campo da altura (o muro tem), a altura dita é o pé-direito
  // ("Altura livre" do galpão, "Altura das paredes" da casa), quando cabe nos limites do campo. Antes ela era lida e
  // ficava de fora, e o galpão continuava com 5 m (pedido da junção do Detalhar, 07/12/2026).
  if (modelo && entendido.altura !== undefined && entendido.peDireito === undefined) {
    const campos = modelo.campos || [];
    const pe = campos.find((c) => c.campo === 'peDireito');
    const v = entendido.altura;
    if (pe && !campos.some((c) => c.campo === 'altura') && Number.isFinite(v)
      && !(typeof pe.minimo === 'number' && v < pe.minimo) && !(typeof pe.maximo === 'number' && v > pe.maximo)) {
      entendido.peDireito = v;
      delete entendido.altura;
    }
  }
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
  descartar(/\b(?:construid[oa]s?|edificad[oa]s?|edificac(?:ao|oes))\b/g);
  // para quem ou onde é a obra (reconferência da etapa B, achado 13): "na casa do cliente", "pro dono da casa", "do
  // vizinho", "da casa da minha sogra". Depois de na/da/do/pro/para o, essas palavras não são item da obra.
  descartar(DE_QUEM_E_A_OBRA);
  if (entendido.troca === true) descartar(/\b(?:troca|trocar|substituir|refazer|reforma|reformar)\b/g);
  // as palavras do tipo: as do que foi achado na frase e as do que ficou valendo
  const doTipo = [achado?.resumo, achado?.semModelo, ...(achado?.semModelo?.comPalavra || []), resumo, { palavras: achado?.usadas }]
    .flatMap((dono) => dono?.palavras || [])
    .map((palavra) => prepararFrase(palavra))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const palavra of new Set(doTipo)) {
    descartar(new RegExp(`(?<![a-z0-9])${paraExpressao(palavra)}s?(?![a-z0-9])`, 'g'));
  }
  const vocabulario = vocabularioDoTipo(resumo, modelo, composicoes, completo.parametros);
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
    const valorDe = (campo) => {
      const valor = entendido[campo];
      return valor !== undefined && valor !== null && valor !== false && valor !== 0 && valor !== '';
    };
    // sobrado com largura e comprimento da construção: a área sai do térreo vezes os andares
    const daConstrucao = resumo.medidas?.construcao;
    const sabe = (campo) => valorDe(campo)
      || Boolean(daConstrucao && campo === daConstrucao.area && valorDe(daConstrucao.largura) && valorDe(daConstrucao.comprimento));
    // "15 x 25 é o terreno ou a construção?" vem primeiro; a área construída espera a resposta
    for (const duvida of duvidas) {
      perguntas.push({ campo: duvida.campo, texto: duvida.texto, tipo: 'opcao', opcoes: duvida.opcoes.map((o) => ({ ...o })) });
    }
    for (const pergunta of resumo.perguntas || []) {
      if (perguntas.length >= vagas) break;
      if (duvidas.length && daConstrucao && pergunta.campo === daConstrucao.area) continue;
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
    duvidas,
    medidasPresumidas,
    doTerreno: [...new Set(doTerreno)],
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
  areasDosBlocos(modelo, informado);

  for (const campo of campos) {
    const nome = campo.campo;
    if (campo.tipo === 'sim-nao') {
      if (informado[nome] === undefined) {
        // "padraoDe": sem resposta, vale o que a pessoa disse do outro campo (a churrasqueira da casa segue a área
        // gourmet: a obra antiga, de antes do campo, continua com a churrasqueira que já tinha)
        if (typeof campo.padraoDe === 'string' && typeof informado[campo.padraoDe] === 'boolean') {
          saida[nome] = informado[campo.padraoDe];
          presumido.push(nome);
          continue;
        }
        // parte opcional (cômodo da casa) que ninguém citou: fica de fora, como se não existisse
        if (campo.opcional === true && campo.padrao === undefined) continue;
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
  // as respostas da conversa "Detalhar a obra" ficam guardadas na obra (quem aplica é js/nucleo/detalhes.js)
  const detalhes = detalhesGuardaveis(entrada.detalhes);
  if (detalhes) saida.detalhes = detalhes;
  return { parametros: saida, faltou, presumido, ajustado, naoLido };
}

/** Versão do formato de `parametros.detalhes` (as respostas da conversa "Detalhar a obra"). */
export const VERSAO_DOS_DETALHES = 1;
/** Respostas guardadas numa obra, no máximo. */
export const MAXIMO_DE_RESPOSTAS = 60;
const ID_DE_RESPOSTA = /^[a-z0-9][a-z0-9-]{0,59}$/;

/**
 * As respostas da conversa "Detalhar a obra" no formato que a obra guarda: { versao, respostas: { idDaPergunta:
 * idDaOpcao | 'pulou' } }. Só confere o formato (ids curtos, de letras minúsculas, dígitos e hífen); quem confere se a
 * pergunta e a opção existem no banco é js/nucleo/detalhes.js (id inventado é ignorado lá). Sem resposta, devolve null.
 * @param {unknown} bruto
 * @returns {{versao: number, respostas: Record<string, string>}|null}
 */
export function detalhesGuardaveis(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const lidas = bruto.respostas;
  if (!lidas || typeof lidas !== 'object' || Array.isArray(lidas)) return null;
  const respostas = {};
  let n = 0;
  for (const [pergunta, opcao] of Object.entries(lidas)) {
    if (n >= MAXIMO_DE_RESPOSTAS) break;
    if (!ID_DE_RESPOSTA.test(pergunta) || typeof opcao !== 'string' || !ID_DE_RESPOSTA.test(opcao)) continue;
    respostas[pergunta] = opcao;
    n += 1;
  }
  return n ? { versao: VERSAO_DOS_DETALHES, respostas } : null;
}

/**
 * Áreas que saem de largura × comprimento nos blocos de medidas do modelo (alteram `informado`):
 * - terreno: com largura e comprimento, a área do terreno é o produto;
 * - construção (casa e sobrado): sem a área construída, ela sai de largura × comprimento; no sobrado, vezes os andares.
 * O terreno nunca entra na área construída.
 */
function areasDosBlocos(modelo, informado) {
  const medidas = modelo.medidas || {};
  const { terreno, construcao } = medidas;
  if (terreno && informado[terreno.largura] > 0 && informado[terreno.comprimento] > 0) {
    informado[terreno.area] = duasCasas(informado[terreno.largura] * informado[terreno.comprimento]);
  }
  if (construcao && !(informado[construcao.area] > 0) && informado[construcao.largura] > 0 && informado[construcao.comprimento] > 0) {
    let andares = 1;
    if (construcao.andares) {
      const campo = (modelo.campos || []).find((c) => c.campo === construcao.andares);
      andares = informado[construcao.andares] > 0 ? informado[construcao.andares] : Number(campo?.padrao) || 1;
      if (campo) andares = limitar(andares, campo);
    }
    informado[construcao.area] = duasCasas(informado[construcao.largura] * informado[construcao.comprimento] * andares);
  }
}

// ───────────────────────── avisos das medidas ─────────────────────────

/** Área "de conversa": "uns 67 m²" (inteiro a partir de 10; abaixo, uma casa). */
function areaDeConversa(valor) {
  return formatarQuantidade(valor >= 10 ? Math.round(valor) : Math.round(valor * 10) / 10, 1);
}

// "a garagem", "a suíte", "a circulação", "a lavanderia"; "o quarto", "o banheiro".
function artigoDoLocal(nome) {
  const primeira = normalizar(String(nome).split(' ')[0]);
  return /(?:a|agem|cao|dade)$|^suite$/.test(primeira) ? 'a' : 'o';
}

/**
 * Área de cada cômodo como a estimativa reparte (m², uma casa decimal), com a faixa de referência do modelo
 * (`faixaDeReferencia` do local: o comum, nunca regra). Sem as medidas exigidas, devolve lista vazia.
 * @param {Record<string, unknown>} parametros
 * @param {Modelo} modelo
 * @returns {Array<{chave: string, regra: string, nome: string, area: number, faixa: {minimo: number, maximo: number}|null}>}
 */
export function areasDosComodos(parametros, modelo) {
  if (!modelo) return [];
  const { parametros: completos, faltou } = completar(parametros, modelo);
  if (faltou.length) return [];
  const regras = new Map((modelo.locais || []).map((l) => [l.chave, l]));
  return locaisDoModelo(modelo, variaveisDoModelo(completos, modelo))
    .filter((local) => local.tipo === 'comodo' && local.variaveis.areaLocal > 0)
    .map((local) => {
      const faixa = regras.get(local.regra)?.faixaDeReferencia;
      return {
        chave: local.chave,
        regra: local.regra,
        nome: local.nome,
        area: Math.round(local.variaveis.areaLocal * 10) / 10,
        faixa: faixa && typeof faixa.minimo === 'number' && typeof faixa.maximo === 'number' ? { minimo: faixa.minimo, maximo: faixa.maximo } : null,
      };
    });
}

/**
 * Avisos das medidas para a tela de confirmação. Nenhum aviso trava: cada um pergunta "Está certo?" e diz para qual
 * campo ir corrigir. As faixas são referência (o comum), nunca regra.
 * - 'nao-cabe': a área do térreo passa da área do terreno, ou a largura e o comprimento da construção não cabem nos do
 *   terreno (de um jeito ou girada);
 * - 'comodo': um cômodo fora da faixa de referência do modelo (o quarto primeiro); `detalhe` cita os outros;
 * - 'area-por-quartos': a área construída por quarto fora do comum, quando nenhum cômodo já avisou.
 * @param {Record<string, unknown>} parametros como saem da tela (texto ou número)
 * @param {Modelo} modelo
 * @returns {Array<{tipo: 'nao-cabe'|'comodo'|'area-por-quartos', texto: string, detalhe?: string, campo: string,
 *   atalhos: Array<{rotulo: string, campo: string}>, comodo?: string, area?: number, faixa?: {minimo: number, maximo: number}}>}
 */
export function avisosDasMedidas(parametros, modelo) {
  if (!modelo) return [];
  const avisos = [];
  const { parametros: p, faltou, ajustado = [] } = completar(parametros, modelo);
  const { terreno, construcao } = modelo.medidas || {};
  const campoDaArea = construcao?.area ?? 'area';

  if (terreno && construcao) {
    const tL = Number(p[terreno.largura]) || 0;
    const tC = Number(p[terreno.comprimento]) || 0;
    const tA = Number(p[terreno.area]) || 0;
    const cL = Number(p[construcao.largura]) || 0;
    const cC = Number(p[construcao.comprimento]) || 0;
    const andares = construcao.andares ? Math.max(1, Number(p[construcao.andares]) || 1) : 1;
    const terreo = cL > 0 && cC > 0 ? cL * cC : (Number(p[campoDaArea]) || 0) / andares;
    const passaDaArea = tA > 0 && terreo > tA + 1e-6;
    const naoCabeNosLados = tL > 0 && tC > 0 && cL > 0 && cC > 0 && !((cL <= tL && cC <= tC) || (cL <= tC && cC <= tL));
    if (passaDaArea || naoCabeNosLados) {
      const campo = cL > 0 ? construcao.largura : campoDaArea;
      avisos.push({ tipo: 'nao-cabe', texto: 'A construção não cabe no terreno: confira as medidas.', campo, atalhos: [{ rotulo: 'Corrigir', campo }] });
    }
  }
  if (faltou.length) return avisos;

  const area = Number(p[campoDaArea]) || 0;
  // Área digitada fora da faixa do modelo: a conta usa o limite, e o texto diz isso (o campo mostra o que foi digitado).
  const defDaArea = (modelo.campos || []).find((c) => c.campo === campoDaArea);
  let noLimite = '';
  if (ajustado.includes(campoDaArea) && defDaArea) {
    if (area === defDaArea.maximo) noLimite = ' (o máximo do app neste modelo)';
    else if (area === defDaArea.minimo) noLimite = ' (o mínimo do app neste modelo)';
  }
  const comArea = `Com ${formatarQuantidade(area, 1)} m²${noLimite}`;
  const quartos = Number(p.quartos) || 0;
  const temQuartos = (modelo.campos || []).some((c) => c.campo === 'quartos');
  const atalhos = [{ rotulo: 'Mudar a área', campo: campoDaArea }, ...(temQuartos ? [{ rotulo: 'Mudar os quartos', campo: 'quartos' }] : [])];
  const fora = areasDosComodos(parametros, modelo).filter((c) => c.faixa && (c.area < c.faixa.minimo || c.area > c.faixa.maximo));
  // um aviso por tipo de cômodo (os quartos têm a mesma área): o quarto primeiro
  const porRegra = [...new Map(fora.map((c) => [c.regra, c])).values()].sort((a, b) => (b.regra === 'quarto') - (a.regra === 'quarto'));
  if (porRegra.length) {
    const [primeiro, ...outros] = porRegra;
    const faixa = `O comum é de ${formatarQuantidade(primeiro.faixa.minimo, 1)} a ${formatarQuantidade(primeiro.faixa.maximo, 1)} m².`;
    const nomeDoComodo = primeiro.nome.replace(/\s+\d+$/, '').toLocaleLowerCase('pt-BR');
    const texto = primeiro.regra === 'quarto' && quartos > 0
      ? `${comArea} e ${quartos} ${quartos === 1 ? 'quarto' : 'quartos'}, cada quarto fica com uns ${areaDeConversa(primeiro.area)} m². ${faixa} Está certo?`
      : `${comArea}, ${artigoDoLocal(nomeDoComodo)} ${nomeDoComodo} fica com uns ${areaDeConversa(primeiro.area)} m². ${faixa} Está certo?`;
    const detalhe = outros.length
      ? `Também fora do comum: ${outros.map((c) => `${c.nome.replace(/\s+\d+$/, '').toLocaleLowerCase('pt-BR')} com uns ${areaDeConversa(c.area)} m² (o comum é de ${formatarQuantidade(c.faixa.minimo, 1)} a ${formatarQuantidade(c.faixa.maximo, 1)} m²)`).join('; ')}.`
      : '';
    avisos.push({
      tipo: 'comodo', texto, ...(detalhe ? { detalhe } : {}), campo: campoDaArea, atalhos,
      comodo: primeiro.regra, area: primeiro.area, faixa: { ...primeiro.faixa },
    });
  } else if (modelo.areaPorQuarto && temQuartos && quartos > 0 && area > 0) {
    const porQuarto = area / quartos;
    const { minimo, maximo } = modelo.areaPorQuarto;
    if (porQuarto < minimo || porQuarto > maximo) {
      avisos.push({
        tipo: 'area-por-quartos',
        texto: `${comArea} e ${quartos} ${quartos === 1 ? 'quarto' : 'quartos'}, ficam uns ${areaDeConversa(porQuarto)} m² de construção por quarto. O comum é de ${formatarQuantidade(minimo, 1)} a ${formatarQuantidade(maximo, 1)} m² por quarto. Está certo?`,
        campo: campoDaArea,
        atalhos,
      });
    }
  }
  for (const alerta of alertasDoModelo(parametros, modelo)) {
    avisos.push({ tipo: 'modelo', codigo: alerta.codigo, texto: alerta.texto, campo: campoDaArea, atalhos: [] });
  }
  return avisos;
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
    .map((local, i) => ({
      id: bases.novoId(), obra, nome: local.nome, tipo: local.tipo, ordem: i + 1, chave: local.chave,
      // cômodo guarda a área que a estimativa deu a ele (m², uma casa decimal)
      ...(local.tipo === 'comodo' && local.variaveis?.areaLocal > 0 ? { area: Math.round(local.variaveis.areaLocal * 10) / 10 } : {}),
    }));
  const localPorChave = new Map(locais.map((l) => [l.chave, l]));

  validas.sort((a, b) => ordemFinal.get(chaveDaOrdem(a)) - ordemFinal.get(chaveDaOrdem(b))
    || localPorChave.get(a.local).ordem - localPorChave.get(b.local).ordem);

  const etapasSemData = [];
  const itens = [];
  let temEstrutural = false;
  // Escolhas da conversa "Detalhar a obra" (js/nucleo/detalhes.js): bases.fatorDaEscolha({servico, categoria, local})
  // devolve o fator de preço do item ({acrescimo, troca}) ou null; local é a chave da regra de local do modelo.
  const fatorDaEscolha = typeof bases.fatorDaEscolha === 'function' ? bases.fatorDaEscolha : null;
  const regraDoLocal = new Map(plano.locais.map((l) => [l.chave, l.regra ?? l.chave]));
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
      const item = {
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
      };
      // escolha da conversa "Detalhar a obra": o fator de preço vem pronto da regra (bases.fatorDaEscolha)
      if (fatorDaEscolha) {
        const fator = fatorDaEscolha({ servico: linha.servico, categoria: item.categoria, local: regraDoLocal.get(linha.local) });
        if (fator) item.fatorDaEscolha = fator;
      }
      itens.push(item);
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
  const estimativa = montar({
    tipo: modelo.tipo,
    nome: modelo.nome,
    parametros: completos,
    area: typeof completos.area === 'number' ? completos.area : null,
    locais,
    linhas,
  }, bases);
  // Os alertas do modelo (prédio alto, elevador e vidro a cotar...) vão junto dos avisos da obra.
  const doModelo = alertasDoModelo(completos, modelo).map((a) => a.texto).filter((t) => !estimativa.avisos.includes(t));
  if (doModelo.length) estimativa.avisos.push(...doModelo);
  return estimativa;
}

/**
 * Os alertas que o próprio modelo traz (lista `alertas` de dados/modelos/<tipo>.json): cada um com a regra `se` (na
 * linguagem das regras do modelo, com os derivados) e o texto. `{nome}` no texto vira o valor da medida, em número de
 * conversa ("uns 24 m²"). `aCotar`: a peça fica fora do total (sem preço de referência no app; a pessoa pede o preço a
 * quem fornece). `soFaixa`: a obra pede projeto e cálculo de profissional; a calculadora mostra só a faixa.
 * Com as medidas exigidas faltando, devolve lista vazia.
 * @param {Record<string, unknown>} parametros
 * @param {Modelo} modelo
 * @returns {Array<{codigo: string, texto: string, aCotar?: string, soFaixa?: true}>}
 */
export function alertasDoModelo(parametros, modelo) {
  if (!modelo || !Array.isArray(modelo.alertas) || !modelo.alertas.length) return [];
  const { parametros: completos, faltou } = completar(parametros || {}, modelo);
  if (faltou.length) return [];
  const variaveis = variaveisDoModelo(completos, modelo);
  const saida = [];
  for (const alerta of modelo.alertas) {
    if (!alerta || typeof alerta.texto !== 'string') continue;
    let vale = false;
    try {
      vale = Boolean(calcular(alerta.se ?? 1, variaveis));
    } catch {
      vale = false;
    }
    if (!vale) continue;
    const texto = alerta.texto.replace(/\{(\w+)\}/g, (_, nome) => (Object.hasOwn(variaveis, nome) ? areaDeConversa(Math.max(0, variaveis[nome])) : ''));
    saida.push({
      codigo: String(alerta.codigo || ''),
      texto,
      ...(typeof alerta.aCotar === 'string' && alerta.aCotar ? { aCotar: alerta.aCotar } : {}),
      ...(alerta.soFaixa === true ? { soFaixa: true } : {}),
    });
  }
  return saida;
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
