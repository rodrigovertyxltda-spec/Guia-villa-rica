// O que a pessoa quer com o texto da barra de baixo (decisão do dono, 06/12/2026): criar uma obra, pedir material,
// perguntar algo da obra ou abrir uma função do app ("quero ver a planilha", "pagar o pessoal": "puxar tudo no chat").
// Regras do app, sem IA: a tela lê o texto com o leitor de pedido (js/telas/compras/texto.js), com o leitor da frase
// da obra (estimador.interpretar) e com a busca das funções e dos números da obra (js/nucleo/comandos.js, lerComando e
// perguntaDeNumero, sobre o índice js/comandos.js) e passa as leituras aqui.
// Puro: roda também no Node (testes de unidade).

import { RESUMO_DOS_TIPOS } from './estimador.js';

/** Texto sem acento, em minúsculas e com um espaço só entre as palavras. */
export function textoSimples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Começo de pergunta ("quanto cimento vai na laje", "onde fica o registro").
const COMECO_DE_PERGUNTA = /^(quanto|quantos|quantas|qual|quais|como|onde|quando|por que|porque|pra que|para que|o que|oque|cade|sera que)\b/;
// Verbos de pedido de material.
const VERBO_DE_PEDIDO = /\b(preciso|precisa|precisamos|precisando|manda|mande|mandar|mandem|traz|traga|tragam|trazer|pede|pedir|peca|pedido|compra|comprar|compre|falta|faltando|faltou|acabou|acabando|entrega|entregar)\b/;
// Palavras de obra nova ("quero construir", "vou fazer uma casa", "reforma da cozinha").
const VERBO_DE_OBRA = /\b(construir|construcao|construindo|levantar|erguer|reformar|reforma|ampliar|ampliacao|obra nova|nova obra|quero fazer|vou fazer|fazer uma|fazer um)\b/;

// Medida de obra dita com o tipo ("casa de 80 m²", "2 quartos", "padrão médio", "galpão de 10 x 20"): a frase descreve
// a obra, mesmo que palavras dela casem com itens da lista da obra atual ("80 m²" de terra, "2" janelas).
// Quartos, banheiros, andares e padrão são sempre da obra. Área, par "A x B" e, no muro e na cerca, metros e fios só
// contam quando estão junto da palavra do tipo ("garagem de 30 m²", "30 metros de muro"): em "30 m² de piso para a
// garagem" a medida é do material (reconferência do Marco 4).
const NUMERO_CURTO = '(?:\\d+|um|uma|dois|duas|tres|quatro|cinco|seis)';
const CONTAGEM_DA_OBRA = new RegExp([
  `\\b${NUMERO_CURTO}\\s+(?:quartos?|dormitorios?|suites?|banheiros?|lavabos?|pavimentos?|andares)\\b`,
  '\\bpadrao\\s+(?:economico|simples|popular|medio|normal|alto|luxo)\\b',
].join('|'));
const AREA_OU_PAR = '\\d+(?:[.,]\\d+)?\\s*(?:m2|m²|metros? quadrados?)(?![\\w²³])|\\d+(?:[.,]\\d+)?\\s*(?:m\\s*)?(?:x|por)\\s*\\d+';
// Muro e cerca: o comprimento ("50 metros") e os fios ("4 fios") também são medida da obra. "2 m³" não é metro.
const TIPOS_DE_COMPRIMENTO = new Set(['muro', 'cerca']);
const COMPRIMENTO = '\\d+(?:[.,]\\d+)?\\s*(?:m|metros?)(?![\\w²³])|\\b\\d+\\s*fios?\\b';
// Entre a palavra do tipo e a medida: até 25 letras, sem trocar de pedaço da frase (vírgula, ponto).
const PERTO = '[^,.;!?]{0,25}?';

// Palavras de medida que vêm depois de "de" e não são material ("2 de altura", "10 m de frente").
const DIMENSOES = new Set(['altura', 'largura', 'comprimento', 'frente', 'fundo', 'fundos', 'profundidade', 'extensao', 'area', 'terreno',
  'lote', 'quintal', 'construcao', 'pe', 'diametro']);
// "10 sacos de cimento", "2 m³ de areia", "30 m² de piso": número (com a unidade, se houver) e "de <material>".
const MEDIDA_DO_MATERIAL = new RegExp(`(?:^|[\\s,;])${NUMERO_CURTO.replace('\\d+', '\\d+(?:[.,]\\d+)?')}\\s*(?:([a-z0-9²³]+)\\.?\\s+)?de\\s+([a-z]+)`, 'g');

const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Palavras de todos os tipos com modelo ("casa terrea", "garagem", "muro"...) e as primeiras palavras delas.
const PALAVRAS_DOS_TIPOS = new Map(RESUMO_DOS_TIPOS.map((r) => [r.tipo, (r.palavras || []).map(textoSimples).filter(Boolean)]));
const PRIMEIRAS_PALAVRAS = new Set([...PALAVRAS_DOS_TIPOS.values()].flat().map((p) => p.split(' ')[0]));

/** Há "N de <material>" no texto, sem ser tipo de obra nem medida ("2 de altura")? */
function temMedidaDoMaterial(t) {
  const doTipo = (palavra) => Boolean(palavra) && (PRIMEIRAS_PALAVRAS.has(palavra) || PRIMEIRAS_PALAVRAS.has(palavra.replace(/s$/, '')));
  for (const m of t.matchAll(MEDIDA_DO_MATERIAL)) {
    const [, unidade, palavra] = m;
    // "um muro de tijolo" e "30 metros de muro" descrevem a obra; "2 de altura" é medida
    if (!doTipo(unidade) && !doTipo(palavra) && !DIMENSOES.has(palavra)) return true;
  }
  return false;
}

/** A palavra do tipo só aparece como destino do material ("para a cerca", "pro muro")? */
function tipoSoComoDestino(t, tipo) {
  const palavras = PALAVRAS_DOS_TIPOS.get(tipo) || [];
  if (!palavras.length) return false;
  const doTipo = `\\b(?:${palavras.map(escapar).join('|')})s?\\b`;
  const todas = t.match(new RegExp(doTipo, 'g')) || [];
  const comoDestino = t.match(new RegExp(`\\b(?:para|pra|pro|pros|pras)\\s+(?:(?:o|a|os|as)\\s+)?${doTipo}`, 'g')) || [];
  return todas.length > 0 && comoDestino.length === todas.length;
}

/** O texto traz medida da obra do tipo lido? */
function temMedidaDaObra(t, tipo) {
  if (CONTAGEM_DA_OBRA.test(t)) return true;
  const palavras = PALAVRAS_DOS_TIPOS.get(tipo) || [];
  if (!palavras.length) return false;
  const doTipo = `\\b(?:${palavras.map(escapar).join('|')})s?\\b`;
  const medida = TIPOS_DE_COMPRIMENTO.has(tipo) ? `(?:${AREA_OU_PAR}|${COMPRIMENTO})` : `(?:${AREA_OU_PAR})`;
  // "garagem de 30 m²", "cerca de 50 metros com 4 fios"; ou "30 metros de muro", "80 m² de casa"
  return new RegExp(`${doTipo}${PERTO}${medida}|${medida}\\s+d[eoa]s?\\s+${doTipo}`).test(t);
}

// Compra já feita ("comprei 10 sacos de cimento por 380 reais"): vai para "Comprei", não vira pedido.
const COMPRA_FEITA = /^(?:eu |ja |hoje |ontem )?(?:comprei|compramos)\b/;
const PAGOU = /\b(?:comprei|compramos|paguei|pagamos)\b/;

// A função "Quanto custa a sua obra" do índice (js/comandos.js): a frase de obra vai direto para a calculadora.
const FUNCAO_DA_CALCULADORA = 'calculadora';

/** Tipos que a barra entende. null: não deu para saber (a tela pergunta "O que você quer fazer?"). */
export const INTENCOES = Object.freeze(['obra', 'pedido', 'pergunta', 'compra', 'abrir']);

// Atalhos para telas da obra quando o texto fala delas ("fechar a semana", "pagar o pedreiro").
const ATALHOS = Object.freeze([
  { id: 'fechamento', regra: /\b(?:fechar|fecha|fechei|fechamento)\b.*\bsemana\b|\bsemana\b.*\b(?:fechar|fechamento)\b/ },
  { id: 'equipe', regra: /\b(?:pagar|paguei|pagamento|diarias?|pedreiro|servente|ajudante|presencas?|equipe)\b/ },
]);

/**
 * As telas da obra de que o texto fala, na ordem: 'fechamento' (fechar a semana) e 'equipe' (pagar, diária, presença).
 * @param {string} texto
 * @returns {string[]}
 */
export function atalhosDoTexto(texto) {
  const t = textoSimples(texto);
  return t ? ATALHOS.filter((a) => a.regra.test(t)).map((a) => a.id) : [];
}

/**
 * Diz o que a pessoa quer com o texto, pelas regras do app.
 * - abrir: o texto pede uma função do app ou um número da obra e não é pedido (nenhuma linha) nem obra nova (nenhum
 *   tipo); ou o sinônimo da função explica a frase inteira (`funcao.cobertura` 1), sem verbo de obra nem medida da
 *   obra, mesmo que o leitor da frase ache um tipo ("Estilos de casa", "casa americana");
 * - pergunta: termina com "?" ou começa com palavra de pergunta;
 * - compra: começa com "comprei" (compra já feita), ou tem "comprei"/"paguei" e o leitor de pedido achou linha;
 * - pedido: tem verbo de pedido e o leitor de pedido achou linha; ou a quantidade vem antes de "de <material>", sem
 *   medida da obra junto da palavra do tipo, e todas as linhas são da lista da obra ("30 m² de piso para a garagem")
 *   ou o tipo só aparece como destino do material ("50 metros de arame para a cerca"); ou o leitor achou linha da
 *   lista da obra;
 * - obra: o leitor da frase achou um tipo de obra e as linhas do pedido, se houver, não são da lista da obra; ou o
 *   tipo veio com medida de obra junto da palavra do tipo ("casa térrea de 80 m², 2 quartos", "cerca de 50 metros com
 *   4 fios", "30 metros de muro"), mesmo que a obra atual tenha itens com esses nomes; ou há palavra de obra nova
 *   ("construir", "reformar") sem item da lista da obra (mesmo sem modelo pronto);
 * - null: nenhum dos três.
 * @param {string} texto o que a pessoa escreveu ou falou
 * - obra também quando o texto fala da área de lazer do resto do terreno ("quero um jardim e uma ducha"; a lista
 *   fechada de dados/lazer.json, lida por calculadora.lerLazerDaFrase) e não pede item da lista da obra (decisão do
 *   dono, 06/12/2026): a calculadora da tela inicial recebe;
 * @param {{linhasDoPedido?: Array<{item?: string|null}>, tipoDaObra?: string|null, citado?: string,
 *   funcao?: object|null, lazer?: boolean}} [leituras]
 *   linhasDoPedido: linhas de lerPedidoEscrito; tipoDaObra e citado: da leitura da frase (interpretar); funcao: a
 *   função ou o número da obra que o texto pede (js/nucleo/comandos.js; a tela passa a primeira, ou null), com
 *   `cobertura` (0 a 1) quando vem de lerComando
 * @returns {'obra'|'pedido'|'pergunta'|'compra'|'abrir'|null}
 */
export function entenderIntencao(texto, leituras = {}) {
  const t = textoSimples(texto);
  if (!t) return null;
  const linhas = Array.isArray(leituras.linhasDoPedido) ? leituras.linhasDoPedido.filter(Boolean) : [];
  const tipo = typeof leituras.tipoDaObra === 'string' && leituras.tipoDaObra ? leituras.tipoDaObra : null;
  const citado = typeof leituras.citado === 'string' && leituras.citado.trim() ? leituras.citado : '';
  const funcao = leituras.funcao && typeof leituras.funcao === 'object' ? leituras.funcao : null;
  const lazer = leituras.lazer === true;
  // "quero ver a planilha", "quanto gastei esse mês?": a função ganha da pergunta, mas não do pedido nem da obra nova.
  if (funcao && !linhas.length && !tipo && !lazer) return 'abrir';
  // "Estilos de casa", "casa americana", "quero ver estilos de casa": o sinônimo da função explica todas as palavras
  // que contam da frase (cobertura 1, js/nucleo/comandos.js), então o "casa" é do nome da função, não obra nova. Com
  // verbo de obra ("quero fazer uma casa americana") ou medida da obra ("casa americana de 2 quartos"), é obra.
  // A calculadora fica de fora: "calcular casa" já vai para ela como obra, com o tipo marcado. A frase da área de
  // lazer (jardim, ducha...) continua indo para a calculadora, como na regra de cima.
  if (funcao && !linhas.length && !lazer && funcao.cobertura >= 1 && funcao.chave !== FUNCAO_DA_CALCULADORA
    && !VERBO_DE_OBRA.test(t) && !temMedidaDaObra(t, tipo)) return 'abrir';
  if (/\?$/.test(t) || COMECO_DE_PERGUNTA.test(t)) return 'pergunta';
  if (COMPRA_FEITA.test(t)) return 'compra';
  const pede = VERBO_DE_PEDIDO.test(t);
  const constroi = VERBO_DE_OBRA.test(t);
  const medida = Boolean(tipo) && temMedidaDaObra(t, tipo);
  // "Paguei" no meio da frase é compra feita, menos quando a frase descreve uma obra nova ("quero construir uma casa
  // de 80 m² ... paguei o sinal"): aí continua "obra".
  if (PAGOU.test(t) && linhas.length && !(tipo && (constroi || medida))) return 'compra';
  if (pede && linhas.length) return 'pedido';
  const daLista = linhas.some((l) => typeof l.item === 'string' && l.item);
  // "30 m² de piso para a garagem", "2 m³ de areia para o muro": a quantidade vem antes de "de <material>" e todas as
  // linhas são da lista da obra. É pedido, mesmo citando um tipo de obra (reconferência do Marco 4). Com a medida
  // junto da palavra do tipo ("laje de 50 m² de concreto", "muro de 30 metros de tijolo"), continua sendo a obra.
  const tudoDaLista = linhas.length > 0 && linhas.every((l) => typeof l.item === 'string' && l.item);
  if (!constroi && !medida && tudoDaLista && temMedidaDoMaterial(t)) return 'pedido';
  // "50 metros de arame para a cerca": o tipo só aparece como destino do material e não há medida da obra.
  if (!constroi && !medida && linhas.length && tipo && temMedidaDoMaterial(t) && tipoSoComoDestino(t, tipo)) return 'pedido';
  if (tipo && (constroi || !daLista || medida)) return 'obra';
  // "Quero um jardim e uma ducha": a área de lazer do resto do terreno (sem item da lista da obra).
  if (lazer && !daLista) return 'obra';
  // "Quero construir um canil": palavra de obra nova sem item da lista (com ou sem modelo pronto).
  if (constroi && (citado || !daLista)) return 'obra';
  if (linhas.length) return 'pedido';
  return null;
}
