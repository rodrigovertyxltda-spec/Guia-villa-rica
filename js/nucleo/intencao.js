// O que a pessoa quer com o texto da barra de baixo (decisão do dono, 06/12/2026): criar uma obra, pedir material
// ou perguntar algo da obra. Regras do app, sem IA: a tela lê o texto com o leitor de pedido
// (js/telas/compras/texto.js) e com o leitor da frase da obra (estimador.interpretar) e passa as duas leituras aqui.
// Puro: roda também no Node (testes de unidade).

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

/** Tipos que a barra entende. null: não deu para saber (a tela pergunta "O que você quer fazer?"). */
export const INTENCOES = Object.freeze(['obra', 'pedido', 'pergunta']);

/**
 * Diz o que a pessoa quer com o texto, pelas regras do app.
 * - pergunta: termina com "?" ou começa com palavra de pergunta;
 * - pedido: tem verbo de pedido e o leitor de pedido achou linha; ou o leitor achou linha da lista da obra;
 * - obra: o leitor da frase achou um tipo de obra (e as linhas do pedido, se houver, não são da lista da obra), ou há
 *   palavra de obra nova ("construir", "reformar") sem item da lista da obra (mesmo sem modelo pronto);
 * - null: nenhum dos três.
 * @param {string} texto o que a pessoa escreveu ou falou
 * @param {{linhasDoPedido?: Array<{item?: string|null}>, tipoDaObra?: string|null, citado?: string}} [leituras]
 *   linhasDoPedido: linhas de lerPedidoEscrito; tipoDaObra e citado: da leitura da frase (interpretar)
 * @returns {'obra'|'pedido'|'pergunta'|null}
 */
export function entenderIntencao(texto, leituras = {}) {
  const t = textoSimples(texto);
  if (!t) return null;
  const linhas = Array.isArray(leituras.linhasDoPedido) ? leituras.linhasDoPedido.filter(Boolean) : [];
  const tipo = typeof leituras.tipoDaObra === 'string' && leituras.tipoDaObra ? leituras.tipoDaObra : null;
  const citado = typeof leituras.citado === 'string' && leituras.citado.trim() ? leituras.citado : '';
  if (/\?$/.test(t) || COMECO_DE_PERGUNTA.test(t)) return 'pergunta';
  const pede = VERBO_DE_PEDIDO.test(t);
  const constroi = VERBO_DE_OBRA.test(t);
  if (pede && linhas.length) return 'pedido';
  const daLista = linhas.some((l) => typeof l.item === 'string' && l.item);
  if (tipo && (constroi || !daLista)) return 'obra';
  // "Quero construir um canil": palavra de obra nova sem item da lista (com ou sem modelo pronto).
  if (constroi && (citado || !daLista)) return 'obra';
  if (linhas.length) return 'pedido';
  return null;
}
