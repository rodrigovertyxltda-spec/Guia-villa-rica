// Sem preço, sem sugestão e sem lei: a conferência pura de todo texto que a IA devolve (regra do dono, 06/12/2026: a
// IA explica, não sugere, não escolhe pela pessoa e não dá preço). O app (js/servicos/ia.js, a explicação que vem da
// IA do servidor) e o servidor (servidor/ia.mjs) usam ESTAS funções: a regra fica num lugar só, com um comportamento só.
// Funções puras: sem rede, sem relógio, sem aparelho. Contrato: docs/servidor-api.md, seção 2.8.

import { filtrarTexto, REMOVIDO } from './ia-validar.js';

/** Tamanho da explicação aceita (letras). */
export const EXPLICACAO_MINIMA = 10;
export const EXPLICACAO_MAXIMA = 1200;

/** Minúsculas e sem acento (o "²" e o "³" ficam). */
function simples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

const NUMERO_POR_EXTENSO = '(?:mil|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|milhao|milhoes|bilhao|bilhoes|dez|onze|doze|quinze|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|um|dois|duas|tres|quatro|cinco|seis|sete|oito|nove)';
const UNIDADE_DE_PRECO = '(?:m2|m²|m3|m³|metro quadrado|metro cubico|metro|saco|kg|quilo|unidade|peca|milheiro|diaria|lata|barra|rolo|litro|galao|caminhao|carrada|viagem|tonelada|hora)';
// Moeda.
const MOEDA = /(?:\b(?:r|us)\s?\$|\$\s?\d|€|£)/;
// Número (em algarismos ou por extenso) seguido de reais, real, centavos, contos, pilas.
const NUMERO_EM_DINHEIRO = new RegExp(`(?:\\d|\\b${NUMERO_POR_EXTENSO})\\s*(?:de\\s+)?(?:reais|real|centavos?|contos?|pilas?)(?![a-z])`);
// Valor por unidade: "35,90/m²", "35,90 por saco", "35 o saco", "120 a diária", "50 cada metro", "10/m²".
const PRECO_POR_UNIDADE = [
  new RegExp(`\\d+,\\d{2}\\s*(?:\\/|por|o|a|cada)\\s*${UNIDADE_DE_PRECO}(?![a-z0-9])`),
  new RegExp(`\\d[\\d.,]*\\s+(?:o|a|cada)\\s+${UNIDADE_DE_PRECO}(?![a-z0-9])`),
  /\d[\d.,]*\s*\/\s*(?:m2|m²|m3|m³|saco|milheiro|diaria|unidade|peca)(?![a-z0-9])/,
];
// Comparação de preço sem número: "mais barato que", "mais caro do que", "sai mais barato", "custa menos", "encarece".
// "O padrão alto usa acabamento mais caro" (sem "que" e sem "sai", "fica" ou "custa") não conta.
const COMPARACAO_DE_PRECO = [
  /\b(?:mais|menos)\s+(?:barat|car)[oa]s?\s+(?:do\s+)?que\b/,
  /\b(?:mais|menos)\s+economic[oa]s?\s+(?:do\s+)?que\b/,
  /\btao\s+(?:barat|car)[oa]s?\s+quanto\b/,
  /\b(?:sai|saem|sair|fica|ficam|ficar|custa|custam|custar)\s+(?:bem\s+|muito\s+|um pouco\s+|pouco\s+)?(?:mais|menos)\s+(?:barat|car)[oa]s?\b/,
  /\b(?:custa|custam|custar|custaria|custariam)\s+(?:bem\s+|muito\s+|um pouco\s+|pouco\s+)?(?:mais|menos)\b/,
  /\b(?:encarece|encarecem|barateia|barateiam)\b/,
];
// Dinheiro sem moeda, sem o número, na conversa: "bolso" ("pesa no bolso", "a diferença no bolso") e "economiza" ou
// "economia" ("com essa opção você economiza"), menos a economia de água e de energia, que é do uso da casa.
const DINHEIRO_SEM_NUMERO = [
  /\bbolsos?\b/,
  /\b(?:economiza|economizam|economizar|economizaria|economizariam|economizou|economia|economias)\b(?!\s+(?:de\s+)?(?:agua|energia)\b)/,
];
// Conta de proporção ("o dobro", "a metade", "3 vezes", "20%") numa frase que fala de preço.
const PROPORCAO = /\b(?:o dobro|o triplo|o quadruplo|a metade|metade|um terco|(?:duas|tres|quatro|cinco|seis|dez)\s+vezes|\d+(?:[.,]\d+)?\s*vezes|por cento)\b|\d\s*%/;
const PRECO_NA_FRASE = /\b(?:custa|custam|custou|custar|custaria|custo|custos|preco|precos|valor|valores|car[oa]s?|barat[oa]s?|sai|saem|paga|pagar|pago|orcamento|investimento|dinheiro|bolso|economia|economiza|economizar|gasto|gastos|gastar|gasta|gastam)\b/;
// Palavra de preço perto de um número (o número que é medida, tempo ou contagem de cômodo não conta): "custa 40",
// "sai 300", "gasta 3 mil", "o gasto é de 20", "a diferença é de 2 mil", "economia de 500". O "dá" + número ("dá uns
// 15 mil") é conferido no texto com acento (PALAVRA_DA): sem acento, "da" é só a preposição.
const PALAVRA_DE_PRECO = /\b(?:custa|custam|custou|custaram|custar|custo|custos|preco|precos|valor|valores|orcamento|investimento|sai|saem|saiu|sairia|sairiam|sai a|sai por|saem a|saem por|sai em torno de|fica em|fica por|ficam em|ficam por|paga|pagar|pago|pagam|cobra|cobram|cobrar|gasto|gastos|gastar|gasta|gastam|gastou|gastaram|gastaria|gastariam|diferenca|economia|economiza|economizar)\b/g;
const PALAVRA_DA = /(?<![\p{L}\p{N}])(?:dá|dão|daria|dariam)(?![\p{L}\p{N}])/gu;
const NUMERO_DEPOIS = new RegExp(`(\\d[\\d.,]*|\\b${NUMERO_POR_EXTENSO}\\b)`);
const MEDIDA_DEPOIS = /^\s*(?:de\s+)?(?:x\b|m\b|m2|m²|m3|m³|cm\b|mm\b|km\b|kg\b|g\b|t\b|metros?\b|centimetros?\b|milimetros?\b|quilos?\b|toneladas?\b|litros?\b|l\b|dias?\b|semanas?\b|meses\b|mes\b|anos?\b|horas?\b|h\b|minutos?\b|quartos?\b|banheiros?\b|comodos?\b|andares\b|andar\b|pavimentos?\b|vagas?\b|sacos?\b|pecas?\b|unidades?\b|un\b|und\b|unid\b|cx\b|caixas?\b|pc\b|pcs\b|ml\b|milheiros?\b|vez(?:es)?\b|graus?\b|°|pessoas?\b|camadas?\b|demaos?\b|fiadas?\b|blocos?\b|tijolos?\b|telhas?\b|barras?\b|latas?\b|rolos?\b|pontos?\b|tomadas?\b|portas?\b|janelas?\b|viagens?\b|caminho(?:es|ao)\b|carrinhos?\b|baldes?\b|placas?\b|chapas?\b|folhas?\b|degraus?\b|pilares?\b|vigas?\b|colunas?\b|furos?\b|ambientes?\b|salas?\b|lances?\b|mudas?\b|pisos?\b|azulejos?\b|lampadas?\b|metro quadrado|metros quadrados|metro cubico|metros cubicos)/;
// Dinheiro em "mil" sem moeda: "3 mil", "uns 15 mil", "1,5 mil", "dois mil e quinhentos", "mil e duzentos", "um
// milhão", "15k". Quando vem uma medida depois ("3 mil tijolos", "mil litros", "2 mil m²"), é contagem, não dinheiro.
const NUMERO_EM_MIL = new RegExp(String.raw`(?:(?:\d[\d.,]*|\b${NUMERO_POR_EXTENSO})\s*(?:mil|milhao|milhoes)\b|\bmil\s+e\s+(?:\d|${NUMERO_POR_EXTENSO}\b))(?:\s+e\s+(?:\d[\d.,]*|${NUMERO_POR_EXTENSO}\b))*`, 'g');
const NUMERO_EM_K = /\b\d+(?:[.,]\d+)?\s?k\b/;

/** Um número de "mil" (ou "milhão") que não é seguido de medida: dinheiro. */
function temDinheiroEmMil(t) {
  for (const m of t.matchAll(NUMERO_EM_MIL)) {
    const depois = t.slice(m.index + m[0].length, m.index + m[0].length + 30);
    if (!MEDIDA_DEPOIS.test(depois)) return true;
  }
  return false;
}

/** Uma palavra de preço (das que a expressão acha) com número perto, que não é medida: preço. */
function palavraComNumero(t, expressao) {
  for (const m of t.matchAll(expressao)) {
    const depois = t.slice(m.index + m[0].length, m.index + m[0].length + 40).split(/[;!?]|\.(?!\d)/)[0];
    const n = NUMERO_DEPOIS.exec(simples(depois));
    if (!n || n.index > 25) continue;
    if (!MEDIDA_DEPOIS.test(simples(depois).slice(n.index + n[0].length))) return true;
  }
  return false;
}

/**
 * O texto fala de preço? Acha moeda (R$, US$), número com reais/centavos ("300 reais", "mil reais"), valor por
 * unidade ("35 o saco", "120 a diária", "35,90/m²"), dinheiro em "mil" sem moeda ("sai 3 mil", "uns 15 mil", "dois
 * mil e quinhentos", "15k"), palavra de preço perto de número ("custa 40", "sai a 12", "fica em 3 mil", "gasta 300",
 * "o gasto é de 20", "dá uns 15", "custo 20% maior"), comparação de preço ("mais barato que", "sai mais caro", "custa
 * menos"), dinheiro sem número ("pesa no bolso", "você economiza") e conta de proporção numa frase de preço ("custa o
 * dobro", "a metade do preço", "3 vezes mais caro"). Medida, tempo e contagem não contam ("área de 80 m²", "fica em 2
 * andares", "o preço do saco de 50 kg", "o dobro da espessura", "3 mil tijolos", "mil litros", "economia de água").
 * @param {unknown} texto
 * @returns {boolean}
 */
export function temPreco(texto) {
  if (typeof texto !== 'string' || !texto) return false;
  const t = simples(texto);
  if (MOEDA.test(t) || NUMERO_EM_DINHEIRO.test(t)) return true;
  if (PRECO_POR_UNIDADE.some((r) => r.test(t))) return true;
  if (COMPARACAO_DE_PRECO.some((r) => r.test(t))) return true;
  if (DINHEIRO_SEM_NUMERO.some((r) => r.test(t))) return true;
  if (temDinheiroEmMil(t) || NUMERO_EM_K.test(t)) return true;
  if (t.split(/[!?;\n]|\.(?!\d)/).some((frase) => PROPORCAO.test(frase) && PRECO_NA_FRASE.test(frase))) return true;
  if (palavraComNumero(t, PALAVRA_DE_PRECO)) return true;
  // "Dá uns 15 mil", "dá 300 no total": o "dá" com acento (no texto sem tirar os acentos).
  return palavraComNumero(String(texto).toLowerCase(), PALAVRA_DA);
}

/** Nome de campo que guarda preço ("preco", "precoUnitario", "custo", "valor", "total"). */
function campoDePreco(chave) {
  const c = simples(chave).replace(/[^a-z]/g, '');
  return /preco|custo|centavo|reais/.test(c) || /^valor/.test(c) || /^(?:sub)?total$/.test(c);
}

/**
 * A resposta inteira da IA está sem preço? Olha todo texto e todo nome de campo, em qualquer profundidade.
 * Campo com nome de preço e valor de número ou de texto com algarismo também é preço (a lista com "preco": 35).
 * @param {unknown} resposta
 * @param {{camposPermitidos?: string[]}} [o] campos que a tarefa pede de propósito (a nota: "valorCentavos")
 * @returns {boolean} true quando não há preço
 */
export function semPreco(resposta, o = {}) {
  const permitidos = new Set(Array.isArray(o.camposPermitidos) ? o.camposPermitidos : []);
  let vistos = 0;
  const limpo = (valor, profundidade) => {
    vistos += 1;
    if (vistos > 5000 || profundidade > 12) return false;
    if (typeof valor === 'string') return !temPreco(valor);
    if (Array.isArray(valor)) return valor.every((v) => limpo(v, profundidade + 1));
    if (valor && typeof valor === 'object') {
      for (const [chave, v] of Object.entries(valor)) {
        if (temPreco(chave)) return false;
        if (!permitidos.has(chave) && campoDePreco(chave) && (typeof v === 'number' || (typeof v === 'string' && /\d/.test(v)))) return false;
        if (!limpo(v, profundidade + 1)) return false;
      }
    }
    return true;
  };
  return limpo(resposta, 0);
}

// Verbo de mandar escolher abrindo a frase ("Use a telha", "Pegue essa", "Por isso, opte pelo bloco", "Para a casa,
// escolha o alto"): no começo do texto ou depois de ponto, ou depois de um começo curto que acaba em vírgula.
const MANDAR_ESCOLHER = new RegExp(String.raw`(?:^|[.!?;:\n]\s*)(?:[^.!?;:\n,]{0,40},\s*)?(?:use|usem|utilize|utilizem|pegue|peguem|escolha|escolham|va|opte|optem|prefira|prefiram|compre|comprem|fique|fiquem|coloque|coloquem|ponha|ponham|faca|facam|contrate|contratem|invista|invistam|aposte|apostem|troque|troquem|adote|adotem|instale|instalem|considere|considerem|procure|procurem|busque|busquem|garanta|garantam|mande|mandem)\b`);

const SUGESTAO = [
  /\b(?:recomend|sugir|suger|sugest|aconselh)\w*/,
  /\b(?:indico|indicamos|indicad[oa]s?)\b/,
  /\badequad[oa]s?\b/,
  /\b(?:no|para o|pro|pra o|pra) seu caso\b/,
  /\bno caso (?:de voce|de vc|da sua obra|da sua casa|do seu terreno)\b/,
  /\bcert[oa]s? (?:para|pra) (?:voce|vc|sua|seu|a sua|o seu)\b/,
  /\b(?:e|eh|seria|sera) (?:o |a )?melhor\b/,
  /\bboa (?:opcao|escolha|pedida)\b/,
  /\b(?:opcao|escolha) (?:certa|ideal|segura|mais segura)\b/,
  MANDAR_ESCOLHER,
  /\b(?:o|a) melhor (?:e|seria|opcao|escolha|alternativa|caminho|solucao|jeito|forma)\b/,
  /\bmelhor (?:opcao|escolha|alternativa|solucao|caminho)\b/,
  /\bmelhor (?:usar|escolher|fazer|comprar|optar|ficar|deixar)\b/,
  /\b(?:o ideal (?:e|seria)|seria o ideal|e o ideal)\b/,
  /\b(?:prefira|prefiram|opte|optem|evite|evitem|compre|comprem|contrate|contratem)\b/,
  /(?<!\b(?:a|sua|da|na|uma|essa|esta|nessa|dessa|desta|nesta)\s)\bescolha\s+(?:o|a|os|as|um|uma)\b/,
  /\bvale (?:mais )?a pena\b/,
  /\bcompensa(?:m|r)?\b/,
  /\bdeveria(?:m)?\b/,
  /\b(?:voce|voces|vc) (?:deve|devem|precisa escolher|tem que escolher)\b/,
  /\bdeve(?:m)? (?:escolher|optar|preferir|comprar|contratar|ficar com)\b/,
  /\bcusto[- ]?beneficio\b/,
  /\bmais em conta\b/,
  /\b(?:eu|nos) (?:escolheria|escolheriamos|usaria|usariamos|faria|fariamos|iria|iriamos|ficaria|ficariamos)\b/,
  /\bse eu fosse (?:voce|vc)\b/,
  /\b(?:na|em) minha opiniao\b/,
  /\bo certo (?:e|seria)\b/,
  // Escolher pela pessoa sem verbo de mandar: "o médio atende bem", "a maioria das pessoas escolhe o médio", "é o mais
  // comum", "o mais escolhido". A tela mostra o que é comum pelo banco; a IA não empurra.
  /\b(?:atende|atendem|atenderia|atenderiam|atendera|atenderao)\s+(?:bem|melhor|muito bem|perfeitamente|tranquilamente)\b/,
  /\b(?:a maioria|a maior parte|muita gente|quase todo mundo|todo mundo|quase todos|os outros)\b(?:\s+\S+){0,3}?\s+(?:escolhe|escolhem|escolheu|escolheram|prefere|preferem|opta|optam|fica com|ficam com|vai de|vao de|pega|pegam|usa|usam)\b/,
  /\b(?:o|a|os|as) mais (?:comum|comuns|escolhid[oa]s?|procurad[oa]s?|pedid[oa]s?|vendid[oa]s?|popular|populares)\b/,
];

/**
 * O texto recomenda, sugere ou escolhe pela pessoa? ("recomendo", "o melhor é", "vale a pena", "prefira",
 * "escolha o médio", "eu escolheria", "é a indicada", "a adequada", "no seu caso", "é melhor" e verbo de mandar
 * escolher abrindo a frase: "Use", "Pegue", "Escolha", "Vá", "Opte"; e sem verbo de mandar: "atende bem", "a maioria
 * escolhe", "o mais comum", "o mais escolhido"). "A escolha fica com você" não conta.
 * @param {unknown} texto
 * @returns {boolean}
 */
export function temSugestao(texto) {
  if (typeof texto !== 'string' || !texto) return false;
  const t = simples(texto);
  return SUGESTAO.some((r) => r.test(t));
}

const NORMA = /\b(?:leis?|normas?|normativ[oa]s?|nbr|abnt|obrigatori\w*|prazo legal|decretos?|portarias?|resolucao|resolucoes|codigo de obras|legisla\w*|multas?)\b/;

/**
 * O texto cita lei, norma ou "obrigatório"? (a explicação da IA não fala disso; o app não dá conselho de lei)
 * @param {unknown} texto
 * @returns {boolean}
 */
export function temNorma(texto) {
  if (typeof texto !== 'string' || !texto) return false;
  return NORMA.test(simples(texto));
}

/**
 * A explicação da IA pode ir para a tela? Texto de EXPLICACAO_MINIMA a EXPLICACAO_MAXIMA letras, sem marcação, sem
 * endereço, sem preço, sem recomendação, sem lei e sem dado de pessoa (o que filtrarTexto tiraria).
 * @param {unknown} texto
 * @param {{maximo?: number}} [o] maximo: um tamanho menor que EXPLICACAO_MAXIMA (a explicação de uma opção)
 * @returns {{ok: true, texto: string} | {ok: false, motivo: 'formato'|'tamanho'|'marcacao'|'preco'|'sugestao'|'norma'|'pessoa'}}
 */
export function conferirExplicacao(texto, o = {}) {
  if (typeof texto !== 'string') return { ok: false, motivo: 'formato' };
  const maximo = Number.isInteger(o.maximo) && o.maximo > 0 ? Math.min(o.maximo, EXPLICACAO_MAXIMA) : EXPLICACAO_MAXIMA;
  const t = texto.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < EXPLICACAO_MINIMA || t.length > maximo) return { ok: false, motivo: 'tamanho' };
  if (/[<>]/.test(t) || /\b(?:https?:|www\.)/i.test(t) || /\[[^\]]*\]\(/.test(t)) return { ok: false, motivo: 'marcacao' };
  if (temPreco(t)) return { ok: false, motivo: 'preco' };
  if (temSugestao(t)) return { ok: false, motivo: 'sugestao' };
  if (temNorma(t)) return { ok: false, motivo: 'norma' };
  if (t.includes(REMOVIDO) || filtrarTexto(t).includes(REMOVIDO)) return { ok: false, motivo: 'pessoa' };
  return { ok: true, texto: t };
}
