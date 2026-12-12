// Regras puras da IA (o Claude, quando o app roda dentro dele): o que vai e o que volta.
// - O que VAI: o texto passa por filtrarTexto antes de sair do aparelho (CPF, CNPJ, telefone, e-mail, chave Pix e nome
//   de pessoa da obra viram "[removido]").
// - O que VOLTA: a resposta da IA é dado de fora e nunca é confiável. Cada função aqui confere campo por campo (tipo,
//   faixa, unidade, lista de valores) e devolve só o que passou. Nada aqui grava: a tela mostra o resultado com a marca
//   "lido pela IA, confira" e só grava quando a pessoa confirma.
// - A IA só ENTENDE. As contas (área de largura × comprimento, perímetro, orçamento) continuam nas regras do app.
//   Na frase da obra, a IA nunca inventa medida: número que não está na frase é descartado.
// - Os textos para a pessoa ficam em TEXTOS_DA_IA (um lugar só).
// Regra pura: sem tela, sem banco, sem rede, sem relógio (o dia de hoje vem de quem chama). Roda também no Node.

import { normalizar, PADROES, UFS } from './modelo.js';
import { ehDia, somarDias } from './datas.js';
import { formatarQuantidade } from './dinheiro.js';
import { interpretar, completar, prepararFrase, marcaDaMedida, MAXIMO_DE_PERGUNTAS } from './estimador.js';
import { conferirLazerDaIA } from './calculadora.js';

/** O que entra no lugar do dado de pessoa. */
export const REMOVIDO = '[removido]';
/** Tamanho máximo do texto que vai para a IA (frase ou pedido). */
export const TEXTO_MAXIMO = 2000;
/** Linhas de um pedido lido pela IA. */
export const LINHAS_MAXIMAS = 30;
/** Tamanho máximo do nome de um item lido pela IA. */
export const NOME_MAXIMO = 80;
/** A quantidade de uma linha precisa ser menor que isto. */
export const QUANTIDADE_LIMITE = 100000;
/** Itens da lista da obra que vão para a IA casar o nome. */
export const NOMES_MAXIMOS = 300;
/** Valor máximo de uma nota lida pela IA, em centavos (R$ 100 milhões): acima disso é engano de leitura. */
export const VALOR_MAXIMO_DA_NOTA = 10000000000;

/** Textos que a pessoa lê. A tela junta a linha das regras ("Lido pelas regras do app.") quando a IA não serviu. */
export const TEXTOS_DA_IA = Object.freeze({
  ligada: 'O app pergunta ao Claude, na sua conta, só quando você toca.',
  foraDoClaude: 'Este link usa as regras do app.',
  semCapacidade: 'Esta cópia do app não tem a IA liberada. O app usa as regras.',
  naoDeixou: 'Você não deixou o app usar a IA.',
  contaSemIA: 'A IA está desligada na sua conta do Claude.',
  naoLiberada: 'A IA não está liberada nesta página.',
  semFotos: 'A IA não lê fotos aqui.',
  limiteDaConta: 'Você chegou ao limite de uso da sua conta do Claude. Tente mais tarde.',
  muitosPedidos: 'A IA está com muitos pedidos agora. Tente de novo daqui a pouco.',
  sessaoAcabou: 'A sua sessão do Claude acabou. Entre de novo e tente outra vez.',
  fotoRecusada: 'A IA não aceitou esta foto. Tente outra, mais nítida.',
  recusou: 'A IA não quis responder a este pedido.',
  vazia: 'A IA não respondeu nada. Tente de novo depois.',
  foraDoFormato: 'A IA respondeu fora do formato. Tente de novo depois.',
  semResposta: 'A IA não respondeu agora. Tente de novo depois.',
  grandeDemais: 'O pedido ficou grande demais para a IA. Mande menos de uma vez.',
  defeito: 'Não deu para usar a IA neste pedido.',
  ocupada: 'A IA ainda está pensando no pedido anterior.',
  semTexto: 'Escreva ou fale o pedido primeiro.',
  semFoto: 'Escolha a foto primeiro.',
  fotoDeOutroTipo: 'A IA lê só foto (JPG, PNG, WEBP ou GIF).',
  fotoGrande: 'A foto é grande demais para a IA.',
  semModelos: 'Não deu para abrir os modelos de obra.',
  semTipo: 'A IA não achou o tipo da obra.',
  tipoDesconhecido: 'A IA respondeu um tipo de obra que o app não tem.',
  semMaterial: 'A IA não achou material com quantidade.',
  notaVazia: 'A IA não achou os dados da nota.',
  notaManual: 'Preencha os dados da nota à mão.',
  notaLida: 'Lido pela IA, confira os dados antes de guardar.',
  partesDescartadas: 'Parte do que a IA leu não passou na conferência. Confira os campos.',
  linhasCortadas: `A IA leu mais de ${LINHAS_MAXIMAS} linhas: ficaram as ${LINHAS_MAXIMAS} primeiras.`,
  linhasDescartadas: 'Algumas linhas que a IA leu não passaram na conferência.',
  semFuncoes: 'Não há função do app para procurar agora.',
  funcaoDesconhecida: 'A IA respondeu uma função que o app não tem.',
  semDuvida: 'Escreva ou fale a dúvida primeiro.',
  semOpcoes: 'Não há opções para a IA explicar agora.',
  explicacaoVazia: 'A IA não explicou nada. Veja o texto do app.',
  explicacaoRecusada: 'A explicação da IA não passou na conferência. Veja o texto do app.',
  opcaoDesconhecida: 'A IA citou uma opção que não está na pergunta. Veja o texto do app.',
});

/** Códigos de recusa que desligam a IA até a página recarregar (sem perguntar de novo). */
export const CODIGOS_QUE_DESLIGAM = Object.freeze(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']);
/** Códigos que são defeito do app (o pedido saiu errado). */
export const CODIGOS_DE_DEFEITO = Object.freeze(['invalid_request', 'prompt_too_large', 'transform_error', 'queue_overflow']);

const MOTIVO_DO_DESLIGAR = Object.freeze({
  not_granted: TEXTOS_DA_IA.naoDeixou,
  sampling_disabled: TEXTOS_DA_IA.contaSemIA,
  not_declared: TEXTOS_DA_IA.naoLiberada,
  capability_disabled: TEXTOS_DA_IA.naoLiberada,
  capability_removed: TEXTOS_DA_IA.naoLiberada,
});

const AVISO_DO_CODIGO = Object.freeze({
  session_expired: TEXTOS_DA_IA.sessaoAcabou,
  image_rejected: TEXTOS_DA_IA.fotoRecusada,
  refused: TEXTOS_DA_IA.recusou,
  empty_completion: TEXTOS_DA_IA.vazia,
  invalid_json: TEXTOS_DA_IA.foraDoFormato,
  upstream_error: TEXTOS_DA_IA.semResposta,
  images_unavailable: TEXTOS_DA_IA.semFotos,
  prompt_too_large: TEXTOS_DA_IA.grandeDemais,
});

/**
 * O que fazer com uma recusa do Claude ({code, message, reason?}; não é Error). Código desconhecido vale como
 * 'upstream_error'. Nunca repita em laço: quem chama mostra o aviso e deixa a pessoa tentar depois (botão).
 * @param {unknown} erro
 * @returns {{codigo: string, aviso: string, cancelado: boolean, desliga: boolean, motivo: string, semFotos: boolean,
 *   tentarDepois: boolean, defeito: boolean}}
 *   desliga: a IA fica desligada até a página recarregar, com `motivo` (para o selo).
 *   semFotos: só a parte de foto sai desta visita. tentarDepois: mostrar "Tentar de novo" (a pessoa decide quando).
 */
export function lerRecusa(erro) {
  const bruto = erro && typeof erro === 'object' && typeof erro.code === 'string' ? erro.code : '';
  const conhecidos = ['cancelled', ...CODIGOS_QUE_DESLIGAM, ...CODIGOS_DE_DEFEITO, 'rate_limited', ...Object.keys(AVISO_DO_CODIGO)];
  const codigo = conhecidos.includes(bruto) ? bruto : 'upstream_error';
  const saida = { codigo, aviso: '', cancelado: false, desliga: false, motivo: '', semFotos: false, tentarDepois: false, defeito: false };
  if (codigo === 'cancelled') return { ...saida, cancelado: true };
  if (CODIGOS_QUE_DESLIGAM.includes(codigo)) return { ...saida, desliga: true, motivo: MOTIVO_DO_DESLIGAR[codigo], aviso: MOTIVO_DO_DESLIGAR[codigo] };
  if (codigo === 'rate_limited') {
    return { ...saida, tentarDepois: true, aviso: erro.reason === 'usage_limit' ? TEXTOS_DA_IA.limiteDaConta : TEXTOS_DA_IA.muitosPedidos };
  }
  if (codigo === 'images_unavailable') return { ...saida, semFotos: true, aviso: TEXTOS_DA_IA.semFotos };
  if (CODIGOS_DE_DEFEITO.includes(codigo)) return { ...saida, defeito: true, aviso: AVISO_DO_CODIGO[codigo] || TEXTOS_DA_IA.defeito };
  return { ...saida, tentarDepois: true, aviso: AVISO_DO_CODIGO[codigo] };
}

// ───────────────────────── o que vai: o texto sem dado de pessoa ─────────────────────────

// Palavras de nome que ficam no texto mesmo quando aparecem no nome de alguém ("da", "Exemplo", "Obra").
const PALAVRAS_QUE_FICAM = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'exemplo', 'teste', 'obra', 'loja', 'casa']);

function palavrasDosNomes(pessoas) {
  const saida = new Set();
  for (const nome of Array.isArray(pessoas) ? pessoas.slice(0, 500) : []) {
    if (typeof nome !== 'string') continue;
    for (const palavra of normalizar(nome).match(/[\p{L}\p{N}]+/gu) || []) {
      if (palavra.length >= 3 && !PALAVRAS_QUE_FICAM.has(palavra) && !/^\d+$/.test(palavra)) saida.add(palavra);
    }
  }
  return saida;
}

// Chave Pix depois da palavra "pix": com sinal (":", "é", "=") ou depois de "chave pix" sai qualquer palavra; sem
// sinal, só a que tem cara de chave (algarismo, @, ponto, traço ou +, com 4 sinais ou mais).
function trocarChavePix(texto) {
  return texto
    .replace(/\b(chave\s+(?:do\s+|de\s+)?pix|pix\s+chave)\b(\s*(?:[:=]|\b[eé]\b)?\s*)([^\s,;]+)/giu, `$1$2${REMOVIDO}`)
    .replace(/\b(pix)\b(\s*(?:[:=]|\b[eé]\b)\s*)([^\s,;]+)/giu, `$1$2${REMOVIDO}`)
    .replace(/\b(pix)\b(\s+)([^\s,;]{4,})/giu, (trecho, pix, espaco, chave) => (/[\d@.+-]/.test(chave) && chave !== REMOVIDO ? `${pix}${espaco}${REMOVIDO}` : trecho));
}

// Número em algarismos ou por extenso, para achar valor em dinheiro ("R$ 1.500,00", "mil e quinhentos reais").
const NUMERO_FALADO = '(?:\\d[\\d.,]*|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|[cq]uatorze|catorze'
  + '|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento'
  + '|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|mil|milh(?:[aã]o|[oõ]es))';
const VALOR_EM_REAIS = new RegExp(`(?<![\\p{L}\\d])${NUMERO_FALADO}(?:\\s+(?:e\\s+)?${NUMERO_FALADO})*\\s*(?:reais|real|centavos?|contos?|pilas?)(?![\\p{L}])`, 'giu');
// Logo depois de pagar, custar, valor, preço ou diária, o número é dinheiro: sai (a palavra fica).
const DEPOIS_DE_PAGAR = /(?<![\p{L}])((?:pagu?ei|pagamos|pagou|pago|paga|pagar|pagamento|adiantei|adiantamento|valor|pre[cç]o|custou|custaram|custa|custam|cobrou|cobra|cobrei|di[aá]ria)(?:\s+(?:de|do|da|foi|é|era|ficou|em|por))*\s*)(?:R\$\s*)?\d[\d.,]*/giu;
// Senha, código e PIN: o que vem depois (com ":", "=" ou "é", até umas palavras adiante; ou o primeiro número até
// três palavras adiante) sai.
const DEPOIS_DA_SENHA = /(?<![\p{L}])(senhas?|c[oó]digos?|pin)(?![\p{L}])([^,;:=\n\d]{0,40}?)(\s*(?:[:=]|(?<![\p{L}])(?:[eé]|fica|vale)(?![\p{L}]))\s*)([^\s,;]+)/giu;
const NUMERO_DEPOIS_DA_SENHA = /(?<![\p{L}])(senhas?|c[oó]digos?|pin)(?![\p{L}])((?:\s+[^\s\d,;]+){0,3}?\s+)([^\s,;]*\d[^\s,;]*)/giu;

/**
 * Tira do texto o que nunca vai para a IA: e-mail, chave Pix, CNPJ, CPF, telefone (8 algarismos ou mais, com ou sem
 * espaço, ponto, traço, parênteses e +55), valor em dinheiro ("R$ 1.500,00", "350 reais", "1.500,00", o número logo
 * depois de "paguei", "valor", "diária"), o que vem depois de senha, código ou PIN e cada palavra do nome das pessoas
 * da obra. Tudo vira "[removido]".
 * Ficam: quantidade, medida ("15 x 25", "2,5 m") e data ("12/12/2026", "2026-12-12"). Corta em TEXTO_MAXIMO.
 * @param {unknown} texto
 * @param {unknown} [pessoas] nomes de quem é da equipe ou da obra
 * @returns {string}
 */
export function filtrarTexto(texto, pessoas = []) {
  let t = String(texto ?? '')
    .slice(0, TEXTO_MAXIMO)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ');
  // valor em reais ("R$ 5.432,10", "500 reais", "5 mil reais"): o dinheiro da pessoa não vai para a IA
  t = tirarValoresEmReais(t);
  // e-mail
  t = t.replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*/gu, REMOVIDO);
  // chave aleatória do Pix (formato de UUID)
  t = t.replace(/\b[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\b/gi, REMOVIDO);
  t = trocarChavePix(t);
  // senha, código e PIN
  t = t.replace(DEPOIS_DA_SENHA, (trecho, palavra, meio, sinal) => `${palavra}${meio}${sinal}${REMOVIDO}`);
  t = t.replace(NUMERO_DEPOIS_DA_SENHA, (trecho, palavra, espaco, valor) => (valor === REMOVIDO ? trecho : `${palavra}${espaco}${REMOVIDO}`));
  // valor em dinheiro: R$, "reais"/"centavos", milhar com centavos ("1.500,00") e o número logo depois de pagar
  t = t.replace(/R\$\s*\d[\d.,]*/giu, REMOVIDO);
  t = t.replace(VALOR_EM_REAIS, REMOVIDO);
  t = t.replace(/(?<![\d.,])\d{1,3}(?:\.\d{3})+,\d{2}(?![\d])/g, REMOVIDO);
  t = t.replace(DEPOIS_DE_PAGAR, (trecho, antes) => `${antes}${REMOVIDO}`);
  // CNPJ (com a barra) e CPF escritos com pontuação
  t = t.replace(/\b\d{2}\.?\d{3}\.?\d{3}\s*\/\s*\d{4}\s*-?\s*\d{2}\b/g, REMOVIDO);
  t = t.replace(/\b\d{3}\.\d{3}\.\d{3}\s*-\s*\d{2}\b/g, REMOVIDO);
  // CPF, CNPJ e telefone só com algarismos e separadores: 8 algarismos ou mais (dia no formato AAAA-MM-DD fica)
  t = t.replace(/\+?\(?\d(?:[ .()-]{0,3}\d){7,}\)?/g, (trecho) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(trecho)) return trecho;
    return trecho.replace(/\D/g, '').length >= 8 ? REMOVIDO : trecho;
  });
  const nomes = palavrasDosNomes(pessoas);
  if (nomes.size) t = t.replace(/[\p{L}\p{M}\p{N}]+/gu, (palavra) => (nomes.has(normalizar(palavra)) ? REMOVIDO : palavra));
  return t.replace(/\[removido\](?:[\s.,-]*\[removido\])+/g, REMOVIDO).replace(/[ \t]+/g, ' ').trim();
}

/** A letra sem acento e minúscula ("É" → "e"), para achar o nome digitado de outro jeito. */
const semAcento = (letra) => letra.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// Valor com "mil"/"milhão" sem "reais" ("deu 450 mil", "uns quinhentos mil"): na dúvida do "Detalhar a obra" é dinheiro.
const VALOR_EM_MIL = new RegExp(`(?<![\\p{L}\\d.,])${NUMERO_FALADO}(?:\\s+(?:e\\s+)?${NUMERO_FALADO})*\\s*(?:mil|milh(?:[aã]o|[oõ]es)|bilh(?:[aã]o|[oõ]es))(?![\\p{L}])`, 'giu');

/**
 * A dúvida do "Detalhar a obra" como vai para a IA (achado da conferência das regras, 06/12/2026): o filtro de sempre
 * (filtrarTexto: nome de pessoa, e-mail, CPF, telefone, Pix, R$), mais o nome inteiro das obras da conta (com ou sem
 * acento, maiúscula ou minúscula) e valor com "mil" ou "milhão" mesmo sem "reais" ("o orçamento deu 450 mil").
 * @param {unknown} texto
 * @param {{pessoas?: unknown, obras?: unknown}} [nomes] pessoas: como em filtrarTexto; obras: nomes das obras
 * @returns {string}
 */
export function filtrarDuvida(texto, nomes = {}) {
  let t = filtrarTexto(texto, nomes && nomes.pessoas);
  const obras = [...new Set((Array.isArray(nomes && nomes.obras) ? nomes.obras : []).slice(0, 500)
    .filter((n) => typeof n === 'string').map((n) => n.replace(/\s+/g, ' ').trim()).filter((n) => n.length >= 3)
    // nome só de palavra comum ("Casa", "Obra de exemplo") não sai: não diz de quem é e a dúvida perderia o sentido
    .filter((n) => (normalizar(n).match(/[\p{L}\p{N}]+/gu) || []).some((p) => !PALAVRAS_QUE_FICAM.has(p))))]
    .sort((a, b) => b.length - a.length);
  for (const nome of obras) {
    const alvo = [...nome].map(semAcento).join('');
    for (let vez = 0; vez < 20; vez += 1) {
      const letras = [...t];
      let normal = '';
      const origem = [];
      letras.forEach((letra, i) => {
        for (const n of semAcento(letra)) {
          normal += n;
          origem.push(i);
        }
      });
      const limite = (i) => i < 0 || i >= normal.length || !/[\p{L}\p{N}]/u.test(normal[i]);
      let achou = -1;
      for (let i = normal.indexOf(alvo); i >= 0; i = normal.indexOf(alvo, i + 1)) {
        if (limite(i - 1) && limite(i + alvo.length)) {
          achou = i;
          break;
        }
      }
      if (achou < 0) break;
      const comeco = origem[achou];
      const fim = origem[achou + alvo.length - 1] + 1;
      t = letras.slice(0, comeco).join('') + REMOVIDO + letras.slice(fim).join('');
    }
  }
  t = t.replace(VALOR_EM_MIL, REMOVIDO);
  return t.replace(/\[removido\](?:[\s.,-]*\[removido\])+/g, REMOVIDO).replace(/[ \t]+/g, ' ').trim();
}

/**
 * Troca valor em reais por "[removido]" (achado da conferência do Painel da obra): "R$ 5.432,10", "R$5 mil",
 * "500 reais", "5 mil reais", "1.234,56 real". Quantidade e medida sem "R$" nem "reais" ficam ("3 sacos", "8 x 10").
 * @param {string} texto
 * @returns {string}
 */
export function tirarValoresEmReais(texto) {
  const numero = '\\d(?:[\\d.,]*\\d)?(?:\\s*(?:mil|milh(?:ão|ao|ões|oes)|k)\\b)?';
  return String(texto ?? '')
    .replace(new RegExp(`R\\$\\s*${numero}`, 'giu'), REMOVIDO)
    .replace(new RegExp(`(?<![\\p{L}\\p{N}])${numero}\\s*(?:de\\s+)?(?:reais|real|conto|contos|pila|pilas)(?![\\p{L}\\p{N}])`, 'giu'), REMOVIDO);
}

/**
 * Nomes dos itens da lista da obra que vão para a IA casar o que leu: sem repetir, sem dado de pessoa,
 * até NOME_MAXIMO letras cada e no máximo NOMES_MAXIMOS. Só o nome: nada de preço, quantidade, loja ou pessoa.
 * @param {unknown} nomes
 * @returns {string[]}
 */
export function nomesParaIA(nomes) {
  const vistos = new Set();
  const saida = [];
  for (const nome of Array.isArray(nomes) ? nomes.slice(0, 2000) : []) {
    if (typeof nome !== 'string') continue;
    const limpo = cortar(filtrarTexto(nome.replace(/\s+/g, ' ').trim()), NOME_MAXIMO);
    const chave = normalizar(limpo);
    if (!limpo || !/\p{L}/u.test(limpo) || vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(limpo);
    if (saida.length >= NOMES_MAXIMOS) break;
  }
  return saida;
}

// ───────────────────────── ajudantes ─────────────────────────

function objeto(valor) {
  return Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);
}

// Corta sem partir letra composta (emoji, acento separado).
function cortar(texto, maximo) {
  const letras = Array.from(texto);
  return letras.length <= maximo ? texto : letras.slice(0, maximo).join('').trim();
}

function textoLimpo(valor, maximo) {
  if (typeof valor !== 'string') return '';
  return cortar(valor.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(), maximo);
}

const igual = (a, b) => Math.abs(a - b) < 1e-9;

/**
 * Os números que a frase diz, já como número: algarismos ("80", "2,5", "1.000") e por extenso ("dois quartos",
 * "quinze por trinta"), pela mesma leitura do estimador (prepararFrase). "m2" e "m3" não contam como número.
 * @param {unknown} frase
 * @returns {number[]}
 */
export function numerosDaFrase(frase) {
  const texto = prepararFrase(String(frase ?? '')).replace(/\bm[23]\b/g, ' ');
  return [...texto.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter(Number.isFinite);
}

// ───────────────────────── o que volta: a frase da obra ─────────────────────────

const PALAVRAS_DO_PADRAO = Object.freeze({
  economico: /\b(?:economic[oa]|simples|popular|baixo padrao|padrao baixo)\b/,
  medio: /\b(?:medio|normal)\b/,
  alto: /\b(?:alto padrao|padrao alto|luxo|fino)\b/,
});
// Palavras do rótulo que não servem para dizer que a frase falou do campo.
const PALAVRAS_FRACAS = new Set(['tem', 'com', 'sem', 'para', 'das', 'dos', 'lugar', 'tirar', 'antigo', 'madeira', 'arame']);

function listaDeModelos(modelos) {
  const lista = Array.isArray(modelos) ? modelos : (objeto(modelos) ? Object.values(modelos) : []);
  return lista.filter((m) => objeto(m) && typeof m.tipo === 'string' && Array.isArray(m.campos));
}

/** Campos do modelo que ficam nos blocos de terreno e de construção (não entram como campo solto). */
export function camposDosBlocos(modelo) {
  const { terreno = null, construcao = null } = modelo?.medidas || {};
  return new Set([
    ...(terreno ? [terreno.largura, terreno.comprimento, terreno.area] : []),
    ...(construcao ? [construcao.largura, construcao.comprimento, construcao.area] : []),
  ].filter(Boolean));
}

/**
 * Confere um campo solto que a IA leu da frase.
 * @returns {{ok: true, valor: number|boolean} | {ok: false, motivo: 'tipo'|'fora-da-faixa'|'nao-dito'|'valor-inicial'}}
 *   'valor-inicial': a frase não diz, mas é o valor inicial do modelo (fica como presumido, pelas regras).
 */
function conferirCampo(def, valor, numeros, textoNormal) {
  if (def.tipo === 'sim-nao') {
    if (typeof valor !== 'boolean') return { ok: false, motivo: 'tipo' };
    if (valor === false) return { ok: true, valor };
    const palavras = normalizar(def.rotulo || def.campo).match(/[a-z]{4,}/g) || [];
    const dito = palavras.filter((p) => !PALAVRAS_FRACAS.has(p)).some((p) => new RegExp(`\\b${p.slice(0, Math.max(4, p.length - 1))}`).test(textoNormal));
    return dito ? { ok: true, valor } : { ok: false, motivo: 'nao-dito' };
  }
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return { ok: false, motivo: 'tipo' };
  if (def.tipo === 'inteiro' && !Number.isInteger(valor)) return { ok: false, motivo: 'tipo' };
  if (valor < 0 || (typeof def.minimo === 'number' && valor < def.minimo) || (typeof def.maximo === 'number' && valor > def.maximo)) {
    return { ok: false, motivo: 'fora-da-faixa' };
  }
  if (numeros.some((n) => igual(n, valor))) return { ok: true, valor };
  if (typeof def.padrao === 'number' && igual(def.padrao, valor)) return { ok: false, motivo: 'valor-inicial' };
  return { ok: false, motivo: 'nao-dito' };
}

function numeroNaFaixa(valor, def) {
  return typeof valor === 'number' && Number.isFinite(valor) && valor > 0
    && !(def && typeof def.minimo === 'number' && valor < def.minimo)
    && !(def && typeof def.maximo === 'number' && valor > def.maximo);
}

// Onde o par "A x B" (ou "A por B") está escrito na frase: cada achado (vazio quando não está).
function achadosDoPar(textoPreparado, a, b) {
  const numero = (n) => String(n).replace('.', '\\.');
  const meio = '\\s*m?\\s*(?:x|por)\\s*';
  const ida = new RegExp(`(?<![-\\d.])${numero(a)}${meio}${numero(b)}(?![\\d])`, 'g');
  const volta = new RegExp(`(?<![-\\d.])${numero(b)}${meio}${numero(a)}(?![\\d])`, 'g');
  return [...textoPreparado.matchAll(ida), ...(a === b ? [] : [...textoPreparado.matchAll(volta)])];
}

// O par "A x B" (ou "A por B") está escrito assim na frase?
function parNaFrase(textoPreparado, a, b) {
  return achadosDoPar(textoPreparado, a, b).length > 0;
}

// Onde a área (o número sozinho, fora de um par) está escrita na frase.
function achadosDaArea(textoPreparado, area) {
  const numero = String(area).replace('.', '\\.');
  return [...textoPreparado.matchAll(new RegExp(`(?<![-\\d.]|\\d\\s*(?:x|por)\\s*)${numero}(?![\\d])(?!\\s*m?\\s*(?:x|por)\\s*\\d)`, 'g'))];
}

/**
 * Um bloco (terreno ou construção) que a IA leu. Só vale quando: os números estão na frase, o par está escrito como
 * par, cada número está na faixa do campo e a marca de quem é a medida (terreno, lote, quintal; construção,
 * construída, edificação) está junto do número: logo depois, ou antes dele no mesmo pedaço da frase (até a vírgula),
 * a mais perto ganha. A palavra "construção" em outro lugar da frase não basta. Galpão: par sem marca é a construção
 * (como nas regras). A construção nunca é o terreno: par, área ou produto iguais aos do terreno saem, a não ser que a
 * frase diga a medida duas vezes ("terreno de 10 x 20 e construção de 10 x 20").
 * @param {'terreno'|'construcao'} nome
 * @param {object} [doTerreno] o terreno já lido (pelas regras ou pela IA), para conferir a construção
 */
function blocoDaIA(nome, bruto, modelo, numeros, textoPreparado, doTerreno = {}) {
  const bloco = modelo.medidas?.[nome];
  if (!bloco || !objeto(bruto)) return null;
  const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
  const parSozinho = nome === 'construcao' && modelo.medidas.parSozinho === 'construcao';
  const marcaBate = (achado) => {
    const marca = marcaDaMedida(achado, Number.POSITIVE_INFINITY);
    return marca === nome || (parSozinho && marca === null);
  };
  const naFrase = (v) => numeros.some((n) => igual(n, v));
  const saida = {};
  const { largura, comprimento, area } = bruto;
  const tL = Number(doTerreno.largura) || 0;
  const tC = Number(doTerreno.comprimento) || 0;
  const tA = Number(doTerreno.area) || (tL * tC) || 0;
  if (largura !== undefined || comprimento !== undefined) {
    if (!numeroNaFaixa(largura, defs.get(bloco.largura)) || !numeroNaFaixa(comprimento, defs.get(bloco.comprimento))) return null;
    if (!naFrase(largura) || !naFrase(comprimento)) return null;
    const achados = achadosDoPar(textoPreparado, largura, comprimento);
    if (!achados.some(marcaBate)) return null;
    const mesmoDoTerreno = nome === 'construcao' && tL > 0 && tC > 0
      && ((igual(largura, tL) && igual(comprimento, tC)) || (igual(largura, tC) && igual(comprimento, tL)));
    if (mesmoDoTerreno && achados.length < 2) return null;
    if (nome === 'construcao' && tA > 0 && igual(largura * comprimento, tA) && achados.length < 2) return null;
    saida.largura = largura;
    saida.comprimento = comprimento;
  }
  if (area !== undefined && area !== null) {
    if (numeroNaFaixa(area, defs.get(bloco.area)) && naFrase(area)) {
      const achados = achadosDaArea(textoPreparado, area);
      const doTerrenoTambem = nome === 'construcao' && tA > 0 && igual(area, tA) && achados.length < 2;
      if (achados.some(marcaBate) && !doTerrenoTambem) saida.area = area;
    }
  }
  return Object.keys(saida).length ? saida : null;
}

function blocoDeParametros(parametros, bloco) {
  if (!bloco) return null;
  const saida = {};
  for (const parte of ['largura', 'comprimento', 'area']) {
    const v = parametros[bloco[parte]];
    if (typeof v === 'number' && Number.isFinite(v)) saida[parte] = v;
  }
  return Object.keys(saida).length ? saida : null;
}

function nomeSugerido(modelo, p) {
  const numero = (v) => formatarQuantidade(Number(v), 2).replace(/\./g, '');
  const porLados = (modelo.perguntas || []).some((pergunta) => pergunta.campo === 'largura');
  if (porLados && p.largura && p.comprimento) return `${modelo.nome} de ${numero(p.largura)} × ${numero(p.comprimento)} m`;
  if (p.area) return `${modelo.nome} de ${numero(p.area)} m²`;
  if (p.comprimento) return `${modelo.nome} de ${numero(p.comprimento)} m`;
  return modelo.nome;
}

function duvidaDoPar(largura, comprimento) {
  return {
    campo: 'terrenoOuConstrucao',
    largura,
    comprimento,
    area: Number((largura * comprimento).toFixed(2)),
    texto: `${formatarQuantidade(largura, 2)} x ${formatarQuantidade(comprimento, 2)} é o terreno ou a construção?`,
    opcoes: [{ valor: 'terreno', rotulo: 'É o terreno' }, { valor: 'construcao', rotulo: 'É a construção' }],
  };
}

/**
 * Confere o que a IA entendeu da frase da obra e junta com a leitura das regras do app (interpretar, com o tipo que
 * a IA achou). Regras de conferência:
 * - tipo: só um dos tipos dos modelos carregados;
 * - campo solto (quartos, banheiros, altura...): só os do modelo, no tipo certo (número, inteiro, sim ou não), dentro da
 *   faixa (fora da faixa: descartado e vai para `faltou`), e o número tem de estar na frase (algarismo ou por extenso).
 *   Número que não está na frase é descartado; se for o valor inicial do modelo, fica como presumido (pelas regras).
 *   Sim ou não: "sim" só se a frase fala do campo;
 * - terreno e construção: valem as regras do app (o estimador). A IA só completa o bloco que as regras não acharam, e
 *   só quando a frase marca de quem é a medida e o par está escrito na frase. Par sem marca vira a dúvida
 *   ("15 x 25 é o terreno ou a construção?"), como o estimador faz. O terreno nunca vira área construída;
 * - padrão de acabamento: o das regras; o da IA só quando a frase usa a palavra;
 * - campo a mais: ignorado.
 * @param {unknown} resposta o JSON que a IA devolveu
 * @param {{frase: string, fraseMandada?: string, modelos: object[]|Record<string, object>, composicoes?: object}} contexto
 *   frase: o que a pessoa escreveu; fraseMandada: o que foi para a IA (filtrado), de onde saem os números aceitos.
 * @returns {{ok: true, entendido: object, lido: object, descartados: Array<{campo: string, motivo: string}>, lidosPelaIA: string[], aviso: string}
 *   | {ok: false, aviso: string}}
 *   entendido: no formato que obras.lerEntendido aceita (a tela de confirmação da obra):
 *     { tipo, terreno?: {largura, comprimento, area}, construcao?: {largura, comprimento, area}, semMarca?: {largura,
 *       comprimento}, presumido?: {terreno, construcao}, <campos soltos do modelo>, padrao?, material? }
 *   lido: no formato de interpretar() (frase, tipo, nomeDoTipo, entendido, parametros, presumido, faltou, naoEntendido,
 *     perguntas, duvidas, medidasPresumidas, nomeSugerido), com origem 'ia', terreno e construcao.
 */
export function validarFrase(resposta, contexto = {}) {
  const modelos = listaDeModelos(contexto.modelos);
  if (!modelos.length) return { ok: false, aviso: TEXTOS_DA_IA.semModelos };
  if (!objeto(resposta)) return { ok: false, aviso: TEXTOS_DA_IA.foraDoFormato };
  if (resposta.tipo === null || resposta.tipo === undefined) return { ok: false, aviso: TEXTOS_DA_IA.semTipo };
  const modelo = typeof resposta.tipo === 'string' ? modelos.find((m) => m.tipo === resposta.tipo) : null;
  if (!modelo) return { ok: false, aviso: TEXTOS_DA_IA.tipoDesconhecido };

  const frase = String(contexto.frase ?? '').slice(0, TEXTO_MAXIMO);
  const mandada = typeof contexto.fraseMandada === 'string' ? contexto.fraseMandada : frase;
  const numeros = numerosDaFrase(mandada);
  const preparada = prepararFrase(mandada);
  const regras = interpretar(frase, modelos, contexto.composicoes, { tipo: modelo.tipo });
  const medidas = modelo.medidas || {};
  const nosBlocos = camposDosBlocos(modelo);
  const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
  const descartados = [];
  const lidosPelaIA = [];

  // 1. o que as regras do app leram (são do app: valem como estão)
  const soltos = {};
  const terreno = {};
  const construcao = {};
  for (const [campo, valor] of Object.entries(regras.entendido || {})) {
    if (campo === 'padrao' || campo === 'material' || campo === 'tipo') continue;
    if (medidas.perimetro === campo && regras.medidasPresumidas?.[campo] === 'perimetro') continue; // conta das regras, não dito
    if (medidas.terreno && Object.values(medidas.terreno).includes(campo)) {
      terreno[Object.keys(medidas.terreno).find((k) => medidas.terreno[k] === campo)] = valor;
    } else if (medidas.construcao && [medidas.construcao.largura, medidas.construcao.comprimento, medidas.construcao.area].includes(campo)) {
      construcao[['largura', 'comprimento', 'area'].find((k) => medidas.construcao[k] === campo)] = valor;
    } else if (defs.has(campo)) soltos[campo] = valor;
  }

  // 2. campos soltos que a IA leu: valem mais que os das regras quando passam na conferência
  const campos = objeto(resposta.campos) ? resposta.campos : {};
  const foraDaFaixa = [];
  // O terreno nunca vira medida da obra: número que as regras leram como do terreno ("lote de 250 m²", "terreno de
  // 12 x 30") não entra em campo de medida (m ou m²), a não ser que as regras também tenham lido o mesmo número para a obra.
  const doTerreno = Array.isArray(regras.doTerreno) ? regras.doTerreno : [];
  const camposDoTerreno = new Set(Object.values(medidas.terreno || {}));
  const daObra = Object.entries(regras.entendido || {})
    .filter(([campo, valor]) => typeof valor === 'number' && !camposDoTerreno.has(campo))
    .map(([, valor]) => valor);
  const soDoTerreno = (valor) => typeof valor === 'number' && doTerreno.some((n) => igual(n, valor)) && !daObra.some((n) => igual(n, valor));
  for (const [campo, valor] of Object.entries(campos).slice(0, 60)) {
    const def = defs.get(campo);
    if (!def || nosBlocos.has(campo)) continue; // campo a mais (ou do bloco, que só vale em terreno/construcao)
    const mesmo = soltos[campo] !== undefined && (soltos[campo] === valor || (typeof valor === 'number' && igual(soltos[campo], valor)));
    if (!mesmo && (def.unidade === 'm' || def.unidade === 'm²') && soDoTerreno(valor)) {
      descartados.push({ campo, motivo: 'terreno' });
      continue;
    }
    const r = conferirCampo(def, valor, numeros, preparada);
    if (!r.ok && r.motivo === 'fora-da-faixa') {
      // fora da faixa do campo ("30 quartos"): sai, mesmo que as regras tenham lido igual, e vai para `faltou`
      descartados.push({ campo, motivo: r.motivo });
      if (mesmo) delete soltos[campo];
      if (soltos[campo] === undefined) foraDaFaixa.push(campo);
      continue;
    }
    // a IA disse o mesmo que as regras (ex.: a área do curral, que as regras tiram de 20 por 30): nada a conferir
    if (mesmo) continue;
    if (r.ok) {
      soltos[campo] = r.valor;
      lidosPelaIA.push(campo);
    } else if (r.motivo !== 'valor-inicial') descartados.push({ campo, motivo: r.motivo });
  }

  // 3. terreno e construção: as regras primeiro; a IA só completa o bloco vazio, sem dúvida em aberto
  const duvidas = (regras.duvidas || []).map((d) => ({ ...d, opcoes: d.opcoes.map((o) => ({ ...o })) }));
  const presumidas = {};
  if (regras.medidasPresumidas?.terreno) presumidas.terreno = true;
  if (regras.medidasPresumidas?.construcao) presumidas.construcao = true;
  for (const [nome, destino] of [['terreno', terreno], ['construcao', construcao]]) {
    if (!medidas[nome] || resposta[nome] === undefined || resposta[nome] === null) continue;
    if (duvidas.length) descartados.push({ campo: nome, motivo: 'duvida' }); // par sem marca: a pessoa decide
    else if (!Object.keys(destino).length) {
      const lido = blocoDaIA(nome, resposta[nome], modelo, numeros, preparada, terreno);
      if (lido) {
        Object.assign(destino, lido);
        lidosPelaIA.push(nome);
      } else descartados.push({ campo: nome, motivo: 'nao-confere' });
    }
  }
  // par que a IA disse não saber de quem é: vira a dúvida, se as regras não acharam nada das medidas
  let semMarca = null;
  if (duvidas.length) [semMarca] = duvidas.map((d) => ({ largura: d.largura, comprimento: d.comprimento }));
  else if (objeto(resposta.semMarca) && medidas.terreno && medidas.construcao && medidas.parSozinho !== 'construcao'
    && !Object.keys(terreno).length && !Object.keys(construcao).length) {
    const { largura, comprimento } = resposta.semMarca;
    if (numeroNaFaixa(largura) && numeroNaFaixa(comprimento) && parNaFrase(preparada, largura, comprimento)
      && numeros.some((n) => igual(n, largura)) && numeros.some((n) => igual(n, comprimento))) {
      semMarca = { largura, comprimento };
      duvidas.push(duvidaDoPar(largura, comprimento));
    }
  }

  // 4. padrão de acabamento e material
  let padrao = PADROES.includes(regras.entendido?.padrao) ? regras.entendido.padrao : null;
  if (!padrao && PADROES.includes(resposta.padrao) && PALAVRAS_DO_PADRAO[resposta.padrao].test(preparada)) {
    padrao = resposta.padrao;
    lidosPelaIA.push('padrao');
  }

  // o "entendido" no formato da tela de confirmação (obras.lerEntendido)
  const entendido = { tipo: modelo.tipo };
  if (Object.keys(terreno).length) entendido.terreno = { ...terreno };
  if (Object.keys(construcao).length) entendido.construcao = { ...construcao };
  if (semMarca) entendido.semMarca = { ...semMarca };
  if (Object.keys(presumidas).length) entendido.presumido = presumidas;
  Object.assign(entendido, soltos);
  if (padrao) entendido.padrao = padrao;
  if (regras.entendido?.material === 'eucalipto') entendido.material = 'eucalipto';
  // A área de lazer (decisão do dono, 06/12/2026): só itens da lista fechada de dados/lazer.json que a frase cita.
  if (contexto.lazer && resposta.lazer !== undefined && resposta.lazer !== null) {
    const lazer = conferirLazerDaIA(resposta.lazer, frase, contexto.lazer);
    if (lazer) {
      entendido.lazer = lazer;
      lidosPelaIA.push('lazer');
    } else {
      const disse = Array.isArray(resposta.lazer) ? resposta.lazer : resposta.lazer?.itens;
      if ((Array.isArray(disse) && disse.length) || resposta.lazer?.nada === true) descartados.push({ campo: 'lazer', motivo: 'nao-confere' });
    }
  }

  // a mesma leitura no formato de interpretar(), com as contas das regras (completar)
  const plano = { ...soltos };
  for (const [nome, bloco] of [['terreno', terreno], ['construcao', construcao]]) {
    for (const [parte, valor] of Object.entries(bloco)) plano[medidas[nome][parte]] = valor;
  }
  if (padrao) plano.padrao = padrao;
  if (entendido.material) plano.material = entendido.material;
  const completo = completar({ ...plano, tipo: modelo.tipo }, modelo);
  const faltou = [...new Set([...completo.faltou, ...foraDaFaixa])];
  const presumido = completo.presumido.filter((c) => !foraDaFaixa.includes(c));
  const sabe = (campo) => plano[campo] !== undefined && plano[campo] !== null && plano[campo] !== false && plano[campo] !== 0;
  const daConstrucao = medidas.construcao;
  const conhecido = (campo) => sabe(campo) || Boolean(daConstrucao && campo === daConstrucao.area && sabe(daConstrucao.largura) && sabe(daConstrucao.comprimento));
  const naoEntendido = regras.tipo === modelo.tipo ? [...(regras.naoEntendido || [])] : [];
  const perguntas = duvidas.map((d) => ({ campo: d.campo, texto: d.texto, tipo: 'opcao', opcoes: d.opcoes.map((o) => ({ ...o })) }));
  const vagas = MAXIMO_DE_PERGUNTAS - (naoEntendido.length ? 1 : 0);
  for (const pergunta of modelo.perguntas || []) {
    if (perguntas.length >= vagas) break;
    if (duvidas.length && daConstrucao && pergunta.campo === daConstrucao.area) continue;
    if (conhecido(pergunta.campo) || (pergunta.dispensa && conhecido(pergunta.dispensa))) continue;
    const def = defs.get(pergunta.campo);
    perguntas.push({ campo: pergunta.campo, texto: pergunta.texto, tipo: def?.tipo ?? 'numero', ...(def?.unidade ? { unidade: def.unidade } : {}) });
  }
  const sobra = (regras.perguntas || []).find((p) => p.campo === 'naoEntendido');
  if (naoEntendido.length && sobra) perguntas.push({ ...sobra, trechos: [...sobra.trechos], servicos: [...(sobra.servicos || [])] });

  const medidasPresumidas = {};
  if (presumidas.terreno) medidasPresumidas.terreno = 'maior';
  if (presumidas.construcao) medidasPresumidas.construcao = 'menor';
  const lido = {
    frase,
    tipo: modelo.tipo,
    nomeDoTipo: modelo.nome,
    modoLivre: false,
    citado: null,
    servicosSugeridos: [...(regras.servicosSugeridos || [])],
    entendido: plano,
    parametros: completo.parametros,
    presumido,
    faltou,
    naoEntendido,
    perguntas,
    duvidas,
    medidasPresumidas,
    nomeSugerido: nomeSugerido(modelo, completo.parametros),
    terreno: blocoDeParametros(completo.parametros, medidas.terreno),
    construcao: blocoDeParametros(completo.parametros, medidas.construcao),
    origem: 'ia',
  };
  return {
    ok: true,
    entendido,
    lido,
    descartados,
    lidosPelaIA: [...new Set(lidosPelaIA)],
    aviso: descartados.length ? TEXTOS_DA_IA.partesDescartadas : '',
  };
}

// ───────────────────────── o que volta: o pedido de material ─────────────────────────

/**
 * Confere uma linha de pedido lida pela IA. Fica só o que passa:
 * nome (texto com letra, sem sinal de controle, até NOME_MAXIMO letras; o resto é cortado), quantidade (número, maior
 * que zero e menor que QUANTIDADE_LIMITE; número escrito como texto não vale), unidade (só da lista; outra vira '').
 */
function conferirLinha(linha, unidades, normalizarUnidade, ditos = null) {
  if (!objeto(linha)) return null;
  const nome = textoLimpo(linha.nome, NOME_MAXIMO);
  if (!nome || !/\p{L}/u.test(nome)) return null;
  const q = linha.quantidade;
  if (typeof q !== 'number' || !Number.isFinite(q) || q <= 0 || q >= QUANTIDADE_LIMITE) return null;
  let quantidade = Math.round(q * 1000) / 1000;
  if (!(quantidade > 0)) return null;
  // Pedido escrito ou falado: a quantidade só vale se o número está no texto. A que a IA inventou ("preciso de
  // cimento" → 50) fica vazia, para a pessoa escrever.
  if (ditos && !ditos.some((n) => igual(n, quantidade))) quantidade = null;
  let unidade = '';
  if (typeof linha.unidade === 'string' && linha.unidade.length <= 30) {
    const lida = typeof normalizarUnidade === 'function' ? normalizarUnidade(linha.unidade) : linha.unidade.trim();
    if (typeof lida === 'string' && unidades.includes(lida)) unidade = lida;
  }
  return { nome, quantidade, unidade };
}

// As quantidades que o texto do pedido diz: os números (algarismos e por extenso, "um saco" = 1), o meio ("meio saco" = 0,5,
// "2 sacos e meio" = 2,5) e as dúzias ("meia dúzia" = 6, "2 dúzias" = 24).
function quantidadesDoTexto(texto) {
  const numeros = numerosDaFrase(texto);
  const preparado = prepararFrase(texto);
  const saida = [...numeros];
  if (/\b(?:um|uma|hum)\b/.test(preparado)) saida.push(1);
  if (/\bmei[oa]\b/.test(preparado)) {
    saida.push(0.5, 1.5);
    for (const n of numeros) saida.push(n + 0.5);
  }
  if (/\bduzias?\b/.test(preparado)) {
    saida.push(12);
    if (/\bmeia\s+duzia\b/.test(preparado)) saida.push(6);
    for (const n of numeros) saida.push(n * 12);
  }
  return saida;
}

/**
 * Confere o pedido de material que a IA leu (escrito, falado ou da foto da lista).
 * - linhas: no máximo LINHAS_MAXIMAS (o resto é cortado, com aviso); cada uma por conferirLinha; com `texto` (o pedido
 *   escrito ou falado, como foi para a IA), a quantidade que não está no texto vem null (a pessoa escreve);
 * - dia: só 'AAAA-MM-DD' que existe no calendário, de hoje até um ano depois; fora disso, null;
 * - urgente: só o valor true.
 * @param {unknown} resposta
 * @param {{hoje?: string, unidades?: string[], normalizarUnidade?: (texto: string) => string, texto?: string}} [contexto]
 *   unidades: a lista do leitor de pedido (js/telas/compras/texto.js, UNIDADES_DA_TELA);
 *   normalizarUnidade: o mesmo leitor ('sacos' → 'saco'; unidadeConhecida).
 * @returns {{ok: boolean, linhas: Array<{nome: string, quantidade: number, unidade: string}>, dia: string|null,
 *   urgente: boolean, aviso: string}}
 */
export function validarPedido(resposta, contexto = {}) {
  const vazio = (aviso) => ({ ok: false, linhas: [], dia: null, urgente: false, aviso });
  if (!objeto(resposta)) return vazio(TEXTOS_DA_IA.foraDoFormato);
  const unidades = Array.isArray(contexto.unidades) ? contexto.unidades : [];
  const ditos = typeof contexto.texto === 'string' ? quantidadesDoTexto(contexto.texto) : null;
  const linhas = [];
  let descartadas = 0;
  let cortadas = false;
  for (const bruta of Array.isArray(resposta.linhas) ? resposta.linhas.slice(0, 200) : []) {
    const linha = conferirLinha(bruta, unidades, contexto.normalizarUnidade, ditos);
    if (!linha) {
      descartadas += 1;
      continue;
    }
    if (linhas.length >= LINHAS_MAXIMAS) {
      cortadas = true;
      break;
    }
    linhas.push(linha);
  }
  if (Array.isArray(resposta.linhas) && resposta.linhas.length > 200) cortadas = true;
  if (!linhas.length) return vazio(TEXTOS_DA_IA.semMaterial);
  const hoje = ehDia(contexto.hoje) ? contexto.hoje : null;
  const dia = ehDia(resposta.dia) && (!hoje || (resposta.dia >= hoje && resposta.dia <= somarDias(hoje, 366))) ? resposta.dia : null;
  let aviso = '';
  if (cortadas) aviso = TEXTOS_DA_IA.linhasCortadas;
  else if (descartadas) aviso = TEXTOS_DA_IA.linhasDescartadas;
  return { ok: true, linhas, dia, urgente: resposta.urgente === true, aviso };
}

// ───────────────────────── o que volta: a nota fiscal ─────────────────────────

/**
 * Confere os dados da nota que a IA leu da foto. O que não passa fica vazio (a pessoa digita):
 * - numero: texto de 1 a 20 sinais (algarismos, letras, ponto, barra, traço e espaço), com pelo menos um algarismo;
 *   número inteiro também vale (vira texto);
 * - cnpj: só algarismos, exatamente 14 (a pontuação sai; letra no meio recusa);
 * - data: 'AAAA-MM-DD' que existe, de 2000 até amanhã;
 * - valor: o total em centavos, número inteiro maior que zero (texto, vírgula ou casa decimal recusam).
 * @param {unknown} resposta
 * @param {{hoje?: string}} [contexto]
 * @returns {{ok: boolean, campos: {numero: string, cnpj: string, data: string, valor: number|null}, lidos: string[], aviso: string}}
 */
export function validarNota(resposta, contexto = {}) {
  const campos = { numero: '', cnpj: '', data: '', valor: null };
  if (!objeto(resposta)) return { ok: false, campos, lidos: [], aviso: TEXTOS_DA_IA.foraDoFormato };
  const lidos = [];
  const { numero, cnpj, data, valorCentavos } = resposta;
  if (typeof numero === 'string') {
    const t = textoLimpo(numero, 40);
    if (/^[0-9A-Za-z./ -]{1,20}$/.test(t) && /\d/.test(t)) campos.numero = t;
  } else if (Number.isSafeInteger(numero) && numero >= 0) campos.numero = String(numero);
  if (campos.numero) lidos.push('numero');
  if (typeof cnpj === 'string' && cnpj.length <= 30 && !/[^\d.\/\s-]/.test(cnpj)) {
    const digitos = cnpj.replace(/\D/g, '');
    if (/^\d{14}$/.test(digitos)) {
      campos.cnpj = digitos;
      lidos.push('cnpj');
    }
  }
  const hoje = ehDia(contexto.hoje) ? contexto.hoje : null;
  if (ehDia(data) && data >= '2000-01-01' && (!hoje || data <= somarDias(hoje, 1))) {
    campos.data = data;
    lidos.push('data');
  }
  if (Number.isSafeInteger(valorCentavos) && valorCentavos > 0 && valorCentavos <= VALOR_MAXIMO_DA_NOTA) {
    campos.valor = valorCentavos;
    lidos.push('valor');
  }
  if (!lidos.length) return { ok: false, campos, lidos, aviso: TEXTOS_DA_IA.notaVazia };
  return { ok: true, campos, lidos, aviso: TEXTOS_DA_IA.notaLida };
}

// ───────────────────────── o que volta: a função do app que o texto pede ─────────────────────────

/** Ações que a barra faz com uma função (abrir; exportar e nova só onde a tela já tem o botão). */
export const ACOES_DA_FUNCAO = Object.freeze(['abrir', 'exportar', 'nova']);
/** Formatos do arquivo de "exportar". */
export const FORMATOS_DA_FUNCAO = Object.freeze(['pdf', 'csv']);
/** Os únicos campos que a resposta pode ter. Qualquer outro (rota, link, endereço...) recusa a resposta inteira. */
export const CAMPOS_DO_COMANDO = Object.freeze(['chave', 'obra', 'acao', 'formato', 'numero']);

/**
 * Confere a função do app que a IA achou no texto da barra. A resposta só vale se cada campo for um valor da lista
 * FECHADA que foi mandada: a chave de uma função que o papel abre, o nome de uma das obras, a ação que aquela função
 * tem e um dos números. Nunca uma rota: campo a mais (rota, href, link...), chave inventada, obra fora da lista, ação
 * que a função não tem ou texto com marcação recusam a resposta inteira (a barra segue pelas regras do app).
 * @param {unknown} resposta o JSON que a IA devolveu
 * @param {{funcoes?: Array<{chave: string, acoes?: string[], formatos?: string[]}>, obras?: string[], numeros?: string[]}} [contexto]
 * @returns {{ok: true, nenhum: boolean, chave: string|null, obra: number|null, acao: string, formato: string|null,
 *   numero: string|null, aviso: ''} | {ok: false, aviso: string}}
 *   obra: a posição da obra na lista mandada (null quando o texto não cita obra ou o nome se repete).
 */
export function validarComando(resposta, contexto = {}) {
  const recusa = (aviso) => ({ ok: false, aviso });
  if (!objeto(resposta)) return recusa(TEXTOS_DA_IA.foraDoFormato);
  if (Object.keys(resposta).some((campo) => !CAMPOS_DO_COMANDO.includes(campo))) return recusa(TEXTOS_DA_IA.foraDoFormato);
  const funcoes = Array.isArray(contexto.funcoes) ? contexto.funcoes.filter((f) => objeto(f) && typeof f.chave === 'string') : [];
  const obras = Array.isArray(contexto.obras) ? contexto.obras.filter((o) => typeof o === 'string') : [];
  const numeros = Array.isArray(contexto.numeros) ? contexto.numeros.filter((n) => typeof n === 'string') : [];
  const { chave = null, obra = null, acao = null, formato = null, numero = null } = resposta;

  // A chave: null ou exatamente uma da lista.
  if (chave !== null && typeof chave !== 'string') return recusa(TEXTOS_DA_IA.foraDoFormato);
  const funcao = chave === null ? null : funcoes.find((f) => f.chave === chave);
  if (chave !== null && !funcao) return recusa(TEXTOS_DA_IA.funcaoDesconhecida);
  // O número: null ou um da lista.
  if (numero !== null && (typeof numero !== 'string' || !numeros.includes(numero))) return recusa(TEXTOS_DA_IA.funcaoDesconhecida);
  // A ação: só as que a função tem ("abrir" sempre).
  if (acao !== null && (typeof acao !== 'string' || !ACOES_DA_FUNCAO.includes(acao))) return recusa(TEXTOS_DA_IA.foraDoFormato);
  const acaoFinal = acao || 'abrir';
  if (acaoFinal !== 'abrir') {
    const tem = funcao && Array.isArray(funcao.acoes) && funcao.acoes.includes(acaoFinal);
    if (!tem) return recusa(TEXTOS_DA_IA.foraDoFormato);
  }
  // O formato: só com "exportar" e só os da função.
  let formatoFinal = null;
  if (formato !== null && (typeof formato !== 'string' || !FORMATOS_DA_FUNCAO.includes(formato))) return recusa(TEXTOS_DA_IA.foraDoFormato);
  if (acaoFinal === 'exportar') {
    const aceitos = funcao && Array.isArray(funcao.formatos) && funcao.formatos.length ? funcao.formatos : ['pdf'];
    if (formato !== null && !aceitos.includes(formato)) return recusa(TEXTOS_DA_IA.foraDoFormato);
    formatoFinal = formato || aceitos[0];
  } else if (formato !== null) {
    return recusa(TEXTOS_DA_IA.foraDoFormato);
  }
  // A obra: null ou exatamente um dos nomes mandados (nome repetido não decide a obra).
  let posicao = null;
  if (obra !== null) {
    if (typeof obra !== 'string') return recusa(TEXTOS_DA_IA.foraDoFormato);
    const i = obras.indexOf(obra);
    if (i < 0) return recusa(TEXTOS_DA_IA.foraDoFormato);
    if (obras.lastIndexOf(obra) === i) posicao = i;
  }
  const nenhum = chave === null && numero === null;
  return { ok: true, nenhum, chave, obra: nenhum ? null : posicao, acao: nenhum ? 'abrir' : acaoFinal, formato: nenhum ? null : formatoFinal, numero, aviso: '' };
}

// ───────────────────────── "Tenho uma dúvida" no "Detalhar a obra" ─────────────────────────
// Decisão do dono (06/12/2026): "o banco de dados e a minha métrica de pensamento fazem as contas e a logística; a IA tem
// que ser explicativa, não sugestiva". A IA só explica os textos do banco: nada de preço, marca, norma, regra, nem
// empurrar uma opção. Se a resposta tropeça em qualquer uma dessas, sai inteira e a tela mostra o texto do banco.

/** Tamanho máximo da explicação que a tela mostra (em letras). */
export const EXPLICACAO_MAXIMA = 400;
/** Os únicos campos que a resposta pode ter. */
export const CAMPOS_DA_EXPLICACAO = Object.freeze(['explicacao', 'opcao']);

// Preço ou número com cara de dinheiro: R$, reais, centavos, "mil" depois de número, milhar com ponto, "12,90" sem
// unidade de medida depois, e porcentagem na mesma frase que preço, custo, caro ou barato.
const TEM_PRECO = [
  /R\$/i,
  /(?<![\p{L}])(reais|centavos?|conto|contos|pila|pilas)(?![\p{L}])/iu,
  /\d\s*mil(?![\p{L}])/iu,
  /(?<![\d.,])\d{1,3}(?:\.\d{3})+(?![\d])/,
  /(?<![\d.,])\d+,\d{2}(?![\d])(?!\s*(?:m²|m³|m2|m3|mm|cm|m|kg|t|l|metros?|cent[ií]metros?|mil[ií]metros?)(?![\p{L}]))/iu,
];
const PORCENTO = /\d\s*(?:%|por\s*cento)/iu;
// Preço sem "R$" (achado da conferência das regras, 06/12/2026): número logo depois de verbo de preço ("custa 80",
// "sai a 95", "fica uns 15"), número por unidade ("80 o metro"), gíria com número ("80 paus"), mil e milhão por
// extenso ("quinze mil a mais") e porcentagem que não seja parte de uma medida ("uns 10% do galpão", "30% de
// inclinação" passam; "15% acima", "15% no total", "15% do total" não). Número seguido de unidade é medida.
const UNIDADE_DEPOIS = String.raw`(?!\s*(?:m²|m³|m2|m3|mm|cm|km|m|kg|t|l|kwh|kw|kva|v|w|graus?|°|metros?|cent[ií]metros?|mil[ií]metros?|quil[oô]metros?|quilos?|litros?|toneladas?|anos?|meses|m[eê]s|dias?|horas?|semanas?|vezes|x|pessoas?|quartos?|banheiros?|vagas?|andares|andar|pavimentos?|camadas?|dem[aã]os|fios?|r[eé]guas?|lados?|carros?|cent[ií]metros?)(?![\p{L}]))`;
const PRECO_SEM_REAIS = [
  new RegExp(String.raw`(?<![\p{L}])(?:custa|custam|custar|custaria|sai|saem|sair|sairia|fica|ficam|ficaria|paga|pagam|pagar|pago|paguei|cobra|cobram|cobrar)\s+(?:(?:uns|umas|cerca\s+de|em\s+torno\s+de|por\s+volta\s+de|perto\s+de|a|por|em|s[oó]|apenas|mais\s+de|menos\s+de|quase|at[eé]|de)\s+)*\d+(?:[.,]\d+)?(?!\d|[.,]\d)${UNIDADE_DEPOIS}`, 'iu'),
  /(?<![\p{L}\p{N}.,])\d+(?:[.,]\d+)?\s+(?:o|a|por|cada)\s+(?:metro|m²|m2|m³|m3|quilo|kg|saco|unidade|pe[cç]a|milheiro|barra|lata|telha|bloco|tijolo)(?![\p{L}])/iu,
  /\d\s*(?:paus|pratas?|pilas?|contos?|mangos?|merr[eé]is|real)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:mil|milh[aã]o|milh[oõ]es|bilh[aã]o|bilh[oõ]es)(?![\p{L}])(?!\s+(?:litros?|metros?|quilos?|tijolos?|blocos?|telhas?|pe[cç]as?|unidades?|watts?|kg|l|m²|m2|m))/iu,
];
// Porcentagem que é medida: "uns 10% do galpão", "30% de inclinação" (não "do total", "do preço", "da obra").
const PORCENTO_DE_MEDIDA = /\d\s*(?:%|por\s*cento)\s+(?:de|do|da|dos|das)\s+(?!(?:pre[cç]o|valor|custo|total|or[cç]amento|gasto|conta|obra|dinheiro)(?![\p{L}]))/iu;

/** Uma porcentagem da frase não é medida ("15% acima", "15% no total", "15% do total")? */
function porcentoDePreco(frase) {
  const achadas = frase.match(new RegExp(PORCENTO.source, 'giu')) || [];
  if (!achadas.length) return false;
  const deMedida = frase.match(new RegExp(PORCENTO_DE_MEDIDA.source, 'giu')) || [];
  return deMedida.length < achadas.length;
}
const FALA_DE_PRECO = /(?<![\p{L}])(pre[cç]o|custo|custa|custam|caro|cara|caros|caras|barato|barata|baratos|baratas|valor|gasto|gastar|or[cç]amento)(?![\p{L}])/iu;
// Conta de preço por proporção ("custa o dobro", "3 vezes mais cara"): a conta é do app. "Dobro" e "metade" passam só
// quando o próprio banco mandado diz ("Custa o dobro em portão").
const VEZES = /(?<![\p{L}\p{N}])(?:\d+(?:,\d+)?|duas|tr[eê]s|quatro|cinco|dez)\s*(?:x|vez|vezes)(?![\p{L}])/iu;
const PROPORCAO = /(?<![\p{L}])(dobro|triplo|qu[aá]druplo|metade)(?![\p{L}])/giu;

// Empurrar uma opção: a IA explica, a pessoa escolhe.
const EMPURRA = [
  /recomend/iu,
  /(?<![\p{L}])(sugiro|sugerimos|sugeriria|sugest[aã]o|aconselh\p{L}*)(?![\p{L}])/iu,
  /(?<![\p{L}])(eu\s+)?escolheria(?![\p{L}])/iu,
  /(?<![\p{L}])(eu\s+(?:iria|faria|usaria|ficaria|pegaria))(?![\p{L}])/iu,
  /vale\s+(mais\s+)?a\s+pena/iu,
  /(?<![\p{L}])compensa[mr]?(?![\p{L}])/iu,
  /(?<![\p{L}])(o|a)\s+melhor\s+(?:[eé]|seria|op[cç][aã]o|escolha|sa[ií]da|caminho)(?![\p{L}])/iu,
  /melhor\s+(op[cç][aã]o|escolha)/iu,
  // "é melhor", "seria melhor", "melhor usar", "melhor ficar com..."
  /(?<![\p{L}])(?:[eé]|seria)\s+(?:bem\s+|muito\s+)?melhor(?![\p{L}])/iu,
  /(?<![\p{L}])melhor\s+(?:usar|ficar|fazer|escolher|pegar|ir|colocar|optar|comprar|deixar|botar|p[oô]r|trocar|investir)(?![\p{L}])/iu,
  /(?<![\p{L}])(o|a)\s+ideal\s+(?:[eé]|seria)(?![\p{L}])/iu,
  /(?<![\p{L}])(indicad[oa]s?|adequad[oa]s?)(?![\p{L}])/iu,
  /(?<![\p{L}])cert[oa]s?\s+(?:para|pra)\s+(?:voc[eê]|o\s+senhor|a\s+senhora|a\s+sua|o\s+seu|sua|seu)(?![\p{L}])/iu,
  /(?<![\p{L}])seu\s+caso(?![\p{L}])/iu,
  /(?<![\p{L}])(prefira|opte|escolha\s+(?:a|o|pela|pelo)|fique\s+com|v[aá]\s+de|deveria\s+(?:escolher|usar|ficar|ir))(?![\p{L}])/iu,
  /(?<![\p{L}])voc[eê]\s+(?:deve|devia|deveria|tem\s+que|tem\s+de)\s+(?:escolher|ficar|optar|preferir|pegar)(?![\p{L}])/iu,
  /no\s+seu\s+lugar/iu,
  // Juízo sobre uma opção (achado da conferência das regras, 06/12/2026): "a melhor de todas", "a escolha certa", "a
  // ideal", "a mais sensata", "superior às outras", "ganha de longe", "se fosse eu", "indicaria", "fica a dica",
  // "pode ir na", "sem medo", "não tem erro", "a pedida", "nem pense", "disparado".
  /(?<![\p{L}])(?:o|a|os|as)\s+melhor(?:es)?(?![\p{L}])/iu,
  /(?<![\p{L}])melhor(?:es)?\s+de\s+(?:todas?|todos|longe)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:o|a|os|as)\s+(?:mais\s+)?(?:sensat[oa]s?|vantajos[oa]s?|acertad[oa]s?|espert[oa]s?|inteligentes?|apropriad[oa]s?|recomendad[oa]s?|aconselh\p{L}*|cert[oa]s?|corret[oa]s?|perfeit[oa]s?)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:escolha|op[cç][aã]o|alternativa|sa[ií]da)\s+(?:mais\s+)?(?:cert[oa]|ideal|corret[oa]|acertad[oa]|perfeit[oa]|sensat[oa]|segur[oa]|inteligente|vantajos[oa]|espert[oa]|interessante)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:ideal|ideais)(?![\p{L}])/iu,
  /(?<![\p{L}])superior(?:es)?\s+(?:[aà]s?|aos?)(?![\p{L}])/iu,
  /(?<![\p{L}])ganha(?:m)?\s+(?:de\s+(?:longe|lavada|todas?|todos)|d[ao]s?\s+(?:outr|demais))/iu,
  /(?<![\p{L}])se\s+(?:fosse|for|f[oô]ssemos)\s+(?:eu|comigo|n[oó]s)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:indicaria|indicar[ií]amos|pegaria|optaria|preferiria|apostaria|compraria)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:fica\s+a\s+dica|a\s+dica\s+[eé]|minha\s+dica|dica\s*:)/iu,
  /(?<![\p{L}])(?:pode|podes|d[aá]\s+pra|d[aá]\s+para)\s+ir\s+(?:na|no|de|com)(?![\p{L}])/iu,
  /(?<![\p{L}])sem\s+medo(?![\p{L}])/iu,
  /(?<![\p{L}])n[aã]o\s+tem\s+(?:erro|como\s+errar)(?![\p{L}])/iu,
  /(?<![\p{L}])a\s+pedida(?![\p{L}])/iu,
  /(?<![\p{L}])nem\s+pens\p{L}*/iu,
  /(?<![\p{L}])disparad[oa]s?(?![\p{L}])/iu,
  /(?<![\p{L}])(?:esque[cç]a|fuja)(?![\p{L}])/iu,
];

// Verbo de mandar escolher no começo da frase (ou depois de vírgula): "Use a telha térmica", "Pegue a de barro",
// "Para o calor, escolha a térmica". "Se você escolher a laje" não conta (o verbo não abre a frase). "Usa" e "Fica com"
// ficam de fora: o próprio banco abre frase assim para descrever ("Usa peças maiores de porcelanato", "Fica com visual
// de pedra"), e a IA repetindo o banco tem de passar.
const MANDA_ESCOLHER = new Set([
  'use', 'pegue', 'escolha', 'fique', 'va', 'opte', 'coloque', 'faca', 'prefira', 'compre', 'instale', 'adote', 'aposte',
  'invista', 'evite', 'troque', 'ponha', 'bote', 'considere',
]);
// "Não use a de fibrocimento", "Nem coloque manta": negação mais verbo de mandar também manda (achado da conferência).
const LIGA_A_FRASE = new Set(['e', 'entao', 'mas', 'ai', 'logo', 'assim', 'so', 'agora', 'portanto', 'nao', 'nem']);
// "Vai na térmica", "Vai de bloco": "vai" abrindo a frase com "na/no/de/com" manda; "Vai em cima da madeira" descreve.
const DEPOIS_DO_VAI = new Set(['na', 'no', 'nas', 'nos', 'de', 'com', 'nessa', 'nesse', 'pela', 'pelo']);

function mandaEscolher(texto) {
  for (const trecho of texto.split(/[.!?;:,\n]+/)) {
    const palavras = (trecho.match(/[\p{L}\p{N}]+/gu) || []).map((p) => normalizar(p));
    let i = 0;
    while (i < palavras.length - 1 && LIGA_A_FRASE.has(palavras[i])) i += 1;
    const verbo = palavras[i];
    if (!verbo) continue;
    if (MANDA_ESCOLHER.has(verbo)) return true;
    if (verbo === 'vai' && DEPOIS_DO_VAI.has(palavras[i + 1])) return true;
  }
  return false;
}

function contaDePreco(bruto, conhecidas) {
  return bruto.split(/(?<=[.!?;])\s+/).some((frase) => {
    if (!FALA_DE_PRECO.test(frase)) return false;
    if (VEZES.test(frase)) return true;
    return [...frase.matchAll(PROPORCAO)].some((m) => !conhecidas.has(normalizar(m[1])));
  });
}

// Norma, lei e regra que obriga: o app não escreve regra (regra 8), nem palavra que diga que algo é exigido.
const NORMA = [
  /(?<![\p{L}])(nbr|abnt|iso|inmetro|norma|normas|normativa|lei|leis|decreto|portaria|resolu[cç][aã]o|c[oó]digo\s+de\s+obras)(?![\p{L}])/iu,
  /obrigat[oó]ri/iu,
  /(?<![\p{L}])(exigid[oa]s?|proibid[oa]s?)\s+por(?![\p{L}])/iu,
  // Quem exige e o que acontece se não fizer (achado da conferência das regras): a explicação não fala disso.
  /(?<![\p{L}])(?:exig\p{L}*|proib\p{L}*|legisla\p{L}*|prefeituras?|alvar[aá]s?|licen[cç]as?|multas?|multad[oa]s?|embarg\p{L}*|bombeiros?|fiscaliza\p{L}*|fiscal|fiscais|habite-se|cart[oó]rios?)(?![\p{L}])/iu,
];

// Marcação, link e endereço de e-mail: a explicação entra como texto, mas nem chega a ir para a tela.
const MARCACAO = /[<>]|https?:|www\.|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+\.[\p{L}]|[\p{L}\p{N}-]+\.(?:com|net|org|br|io|app|site|online|shop|store)(?![\p{L}])/iu;
const SIMBOLO_DE_MARCA = /[®™©]/u;

/** As palavras dos textos que foram para a IA (sem acento, minúsculas): a régua do que é nome "conhecido". */
function palavrasConhecidas(textos) {
  const saida = new Set();
  for (const t of Array.isArray(textos) ? textos : []) {
    if (typeof t !== 'string') continue;
    for (const p of t.match(/[\p{L}\p{N}]+/gu) || []) saida.add(normalizar(p));
  }
  return saida;
}

// Palavras comuns de começo de frase (sem acento): a primeira palavra da frase passa se é uma destas ou se estava nos
// textos mandados. Qualquer outra com maiúscula no começo pode ser marca ("Zentrix faz a telha...").
const COMECO_DE_FRASE = new Set([
  // artigos, pronomes e palavras de apontar
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'ele', 'ela', 'eles', 'elas', 'isso', 'isto', 'esse', 'essa',
  'esses', 'essas', 'este', 'esta', 'estes', 'estas', 'aquele', 'aquela', 'aqueles', 'aquelas', 'aquilo', 'voce',
  'voces', 'quem', 'que', 'qual', 'quais', 'cada', 'todo', 'toda', 'todos', 'todas', 'nenhum', 'nenhuma', 'algum',
  'alguma', 'alguns', 'algumas', 'outro', 'outra', 'outros', 'outras', 'ambos', 'ambas', 'seu', 'sua', 'seus', 'suas',
  'nosso', 'nossa', 'tudo', 'nada', 'muito', 'muita', 'muitos', 'muitas', 'pouco', 'pouca', 'poucos', 'poucas',
  'quanto', 'quanta', 'quantos', 'quantas', 'mesmo', 'mesma',
  // preposições e contrações
  'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'num', 'numa', 'para', 'pra', 'pro', 'por', 'pelo',
  'pela', 'pelos', 'pelas', 'com', 'sem', 'sob', 'sobre', 'entre', 'ate', 'apos', 'desde', 'contra', 'ao', 'aos',
  'dessa', 'desse', 'dessas', 'desses', 'nesse', 'nessa', 'nesses', 'nessas', 'neste', 'nesta', 'deste', 'desta',
  'naquele', 'naquela', 'daquele', 'daquela', 'conforme', 'durante', 'perto', 'longe', 'dentro', 'fora', 'embaixo',
  'acima', 'abaixo',
  // ligação e advérbios
  'e', 'mas', 'ou', 'porque', 'pois', 'quando', 'como', 'se', 'embora', 'enquanto', 'entao', 'logo', 'assim', 'porem',
  'caso', 'ja', 'tambem', 'ainda', 'so', 'apenas', 'mais', 'menos', 'bem', 'mal', 'sim', 'nao', 'nem', 'onde',
  'depois', 'antes', 'agora', 'hoje', 'sempre', 'nunca', 'aqui', 'ali', 'la', 'alem', 'inclusive', 'normalmente',
  'geralmente', 'quase', 'tanto', 'tanta', 'portanto', 'resumindo', 'basicamente', 'olha', 'veja', 'note',
  'repare', 'exemplo', 'tipo', 'sobretudo', 'principalmente', 'claro', 'certo', 'ok',
  // verbos comuns ("É" fica igual a "e", acima)
  'sao', 'foi', 'era', 'eram', 'sera', 'seria', 'tem', 'ha', 'fica', 'ficam', 'vai', 'vao', 'pode', 'podem',
  'serve', 'servem', 'faz', 'fazem', 'da', 'dao', 'deixa', 'deixam', 'precisa', 'precisam', 'pede', 'pedem', 'ajuda',
  'ajudam', 'segura', 'seguram', 'protege', 'protegem', 'funciona', 'funcionam', 'existe', 'existem', 'significa',
  'quer', 'querem', 'esquenta', 'aguenta', 'leva', 'levam', 'muda', 'mudam', 'entra', 'entram', 'vem', 'sai', 'saem',
  'chama', 'chamam', 'chamado', 'chamada', 'trata', 'parece', 'parecem', 'costuma', 'costumam', 'depende', 'dependem',
  'mostra', 'diz', 'dizem', 'conta', 'contam', 'passa', 'passam', 'cobre', 'cobrem', 'evita', 'evitam', 'dura',
  'duram', 'pesa', 'pesam', 'custa', 'custam', 'gasta', 'gastam', 'tira', 'tiram', 'aumenta', 'aumentam', 'diminui',
  'diminuem', 'reduz', 'reduzem', 'melhora', 'piora', 'esta', 'estao', 'tinha', 'havia', 'existia',
  // mandar confirmar com o profissional (o banco termina assim o que é de estrutura, terreno, altura, elétrica e gás)
  'confirme', 'confira', 'consulte', 'pergunte', 'fale', 'converse', 'chame',
]);

/** A palavra (sem acento) estava nos textos mandados, ou no singular ("Telhas" → "telha")? */
function conhecida(palavra, conhecidas) {
  const n = normalizar(palavra);
  return conhecidas.has(n) || (n.length > 3 && n.endsWith('s') && conhecidas.has(n.slice(0, -1)));
}

/**
 * Palavra com cara de nome próprio (marca, fabricante, pessoa, lugar) que não estava nos textos mandados: começa com
 * maiúscula no meio da frase, ou é sigla toda em maiúsculas, ou abre a frase sem ser palavra comum de começo de frase
 * ("Zentrix faz a telha..."). O app não tem lista de marcas: a régua é o que foi mandado.
 */
function nomeDeFora(texto, conhecidas) {
  const frases = texto.split(/(?<=[.!?:;])\s+|\n+/);
  for (const frase of frases) {
    const palavras = frase.match(/[\p{L}\p{N}]+/gu) || [];
    for (let i = 0; i < palavras.length; i += 1) {
      const p = palavras[i];
      if (!/^\p{Lu}/u.test(p) || conhecida(p, conhecidas)) continue;
      const sigla = p.length >= 2 && p === p.toUpperCase() && /\p{L}/u.test(p);
      if (sigla || i > 0 || !COMECO_DE_FRASE.has(normalizar(p))) return true;
    }
  }
  return false;
}

// Marca em minúscula (achado da conferência das regras, 06/12/2026): "telha tipo xyz", "da marca xyz", "(xyz)" e
// "a telha da xyz", quando a palavra não estava nos textos mandados. O app não tem lista de marcas: a régua é o que foi
// mandado mais as palavras comuns.
const ANTES_DA_MARCA = new Set(['marca', 'marcas', 'fabricante', 'fabricantes', 'tipo', 'modelo', 'linha']);
const PECA = new Set([
  'telha', 'telhas', 'bloco', 'blocos', 'tijolo', 'tijolos', 'tinta', 'tintas', 'cano', 'canos', 'tubo', 'tubos', 'piso',
  'pisos', 'janela', 'janelas', 'porta', 'portas', 'manta', 'mantas', 'cimento', 'argamassa', 'porcelanato', 'ceramica',
  'rejunte', 'forro', 'fio', 'fios', 'cabo', 'cabos', 'disjuntor', 'registro', 'torneira', 'chuveiro', 'vaso', 'louca',
  'loucas', 'vidro', 'perfil', 'prego', 'parafuso', 'caixa', 'laje', 'placa', 'placas', 'impermeabilizante', 'massa',
]);
const LUGAR_COMUM = new Set([
  'casa', 'obra', 'frente', 'fundo', 'fundos', 'lado', 'sala', 'cozinha', 'quarto', 'quartos', 'banheiro', 'garagem',
  'galpao', 'piscina', 'parede', 'paredes', 'teto', 'chao', 'telhado', 'laje', 'muro', 'area', 'pia', 'janela', 'porta',
  'entrada', 'saida', 'cima', 'baixo', 'meio', 'canto', 'cor', 'loja', 'regiao', 'cidade', 'rede', 'agua', 'luz', 'chuva',
  'sol', 'rua', 'varanda', 'escada', 'calcada', 'gourmet', 'servico', 'lavanderia', 'sobrado', 'ampliacao', 'reforma',
  'cobertura', 'cerca', 'curral', 'fossa', 'esgoto', 'sombra', 'noite', 'dia', 'tarde', 'manha', 'frio', 'calor',
  'predio', 'edificio', 'apartamento', 'apto', 'chale', 'cabana', 'mezanino', 'elevador', 'pilotis', 'andar', 'andares',
  'portao', 'grade', 'grades', 'corrimao', 'alambrado', 'policarbonato', 'serralheria', 'esquadria', 'esquadrias', 'sacada',
  'box', 'espelho', 'espelhos', 'envidracamento', 'vidraceiro', 'vidracaria', 'vitrine', 'tampo', 'divisoria',
]);

function marcaEmMinuscula(texto, conhecidas) {
  const deFora = (p) => p && !conhecida(p, conhecidas) && !COMECO_DE_FRASE.has(normalizar(p)) && !LUGAR_COMUM.has(normalizar(p)) && /\p{L}/u.test(p);
  for (const m of texto.matchAll(/\(\s*([\p{L}\p{N}-]+)\s*\)/gu)) if (deFora(m[1])) return true;
  const palavras = texto.match(/[\p{L}\p{N}]+/gu) || [];
  for (let i = 0; i < palavras.length - 1; i += 1) {
    const n = normalizar(palavras[i]);
    if (ANTES_DA_MARCA.has(n) && deFora(palavras[i + 1])) return true;
    if (PECA.has(n) && (normalizar(palavras[i + 1]) === 'da' || normalizar(palavras[i + 1]) === 'do') && deFora(palavras[i + 2])) return true;
  }
  return false;
}

// A dúvida pede para escolher ou comparar ("qual é a melhor?", "qual não esquenta?", "térmica ou fibrocimento"): aí a
// opção que a IA achar seria a IA escolhendo pela pessoa. O "Você quis dizer" só vale quando a pessoa DESCREVEU o que
// quer ou o que tem ("quero a que tem isolante no meio").
const PEDE_ESCOLHA = [
  /\?/,
  /^\s*(?:qual|quais|o\s+que|oque|como|por\s*que|porque|pq|devo|deveria|vale|compensa|ser[aá]|quanto|quantos|quanta|quantas|onde|[eé]\s+melhor)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:melhor|melhores|pior|piores|diferen[cç]as?|compar\p{L}*|recomend\p{L}*|indic\p{L}*|suger\p{L}*|sugir\p{L}*|sugest\p{L}*|aconselh\p{L}*|escolho|escolher|escolheria|devo|deveria|vale\s+a\s+pena|compensa|n[aã]o\s+sei|ajud\p{L}*|ou)(?![\p{L}])/iu,
  // Pede para o app escolher sem "?" (achado da conferência das regras): "escolhe pra mim", "decide você", "tanto faz",
  // "qualquer uma", "quero a mais barata", "a que esquenta menos", "manda a que...".
  /(?<![\p{L}])(?:escolh\p{L}*|decid\p{L}*|decis\p{L}*|tanto\s+faz|(?:pra|para|por)\s+mim|qualquer|quaisquer|menos|manda|mande)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:o|a|os|as)\s+mais\s+\p{L}+/iu,
  /(?<![\p{L}])(?:o|a|os|as)\s+que\s+(?:menos|mais|n[aã]o)(?![\p{L}])/iu,
];

/**
 * A dúvida pede para o app escolher ou comparar (pergunta, "qual", "melhor", "ou"...)? Então a resposta da IA não traz
 * opção nenhuma: a pessoa lê a explicação e escolhe tocando no cartão.
 * @param {string} duvida
 */
export function duvidaPedeEscolha(duvida) {
  const t = typeof duvida === 'string' ? duvida : '';
  return PEDE_ESCOLHA.some((r) => r.test(t));
}

/** O texto até a última frase inteira que cabe em `maximo` letras ('' se nem a primeira frase cabe). */
function ateAUltimaFrase(texto, maximo) {
  if (texto.length <= maximo) return texto;
  const parte = texto.slice(0, maximo + 1);
  let fim = -1;
  for (const m of parte.matchAll(/[.!?](?=\s|$)/gu)) if (m.index < maximo) fim = m.index;
  return fim > 0 ? texto.slice(0, fim + 1).trim() : '';
}

/**
 * A explicação da IA pode aparecer? Para quem não vê preço (critério 4), explicação com número não aparece: a tela
 * mostra o texto do banco (achado da conferência das regras, 06/12/2026: preço escrito de um jeito que o validador
 * não pega não chega a quem não pode ver).
 * @param {unknown} resposta o que explicarOpcao devolveu
 * @param {boolean} verValores a pessoa vê preço nesta obra
 * @returns {boolean}
 */
export function explicacaoParaMostrar(resposta, verValores) {
  if (!resposta || !resposta.ok || typeof resposta.explicacao !== 'string') return false;
  return verValores || !/\d/.test(resposta.explicacao);
}

/**
 * Confere a explicação que a IA deu para a dúvida da pessoa numa pergunta do "Detalhar a obra".
 * Vale só {explicacao, opcao}: explicacao é texto curto; opcao é null ou o id de uma das opções mandadas (a tela
 * pergunta "Você quis dizer: …?" e só escolhe com o toque da pessoa). Recusa a resposta inteira (e a tela mostra o texto
 * do banco): campo a mais, opção fora da lista, marcação ou link, preço (R$, reais, número com cara de dinheiro, conta
 * de proporção como "custa o dobro"), palavra que empurra uma opção ("recomendo", "eu escolheria", "vale mais a pena",
 * "o melhor é", "é melhor", "a mais indicada", "compensa", "no seu caso", "Use a...", "Pegue a..."), norma ou lei,
 * palavra que diz que algo é exigido, marca (®, ™ ou nome com maiúscula que não estava nos textos mandados, também
 * abrindo a frase). Com a dúvida que pede escolha ou comparação (duvidaPedeEscolha), a opção sai (fica null).
 * @param {unknown} resposta o JSON que a IA devolveu
 * @param {{opcoes?: string[], conhecidas?: string[], duvida?: string}} [contexto] opcoes: os ids mandados; conhecidas:
 *   os textos mandados; duvida: o que a pessoa perguntou (como foi mandado)
 * @returns {{ok: true, explicacao: string, opcao: string|null, aviso: ''} | {ok: false, aviso: string, motivo: string}}
 *   motivo (para os testes): 'formato' | 'vazia' | 'longa' | 'opcao' | 'marcacao' | 'preco' | 'empurra' | 'norma' | 'marca'
 */
export function validarExplicacao(resposta, contexto = {}) {
  const recusa = (motivo, aviso = TEXTOS_DA_IA.explicacaoRecusada) => ({ ok: false, aviso, motivo });
  if (!objeto(resposta)) return recusa('formato', TEXTOS_DA_IA.foraDoFormato);
  if (Object.keys(resposta).some((campo) => !CAMPOS_DA_EXPLICACAO.includes(campo))) return recusa('formato', TEXTOS_DA_IA.foraDoFormato);
  const ids = Array.isArray(contexto.opcoes) ? contexto.opcoes.filter((id) => typeof id === 'string') : [];
  const opcao = resposta.opcao === undefined ? null : resposta.opcao;
  if (opcao !== null && (typeof opcao !== 'string' || !ids.includes(opcao))) return recusa('opcao', TEXTOS_DA_IA.opcaoDesconhecida);
  if (typeof resposta.explicacao !== 'string') return recusa('formato', TEXTOS_DA_IA.foraDoFormato);
  const bruto = resposta.explicacao;
  if (MARCACAO.test(bruto)) return recusa('marcacao');
  const inteira = textoLimpo(bruto, Number.MAX_SAFE_INTEGER);
  if (!inteira || !/\p{L}/u.test(inteira)) return recusa('vazia', TEXTOS_DA_IA.explicacaoVazia);
  // Texto comprido: corta na última frase inteira que cabe (nunca no meio da frase); sem frase inteira, recusa.
  const explicacao = ateAUltimaFrase(inteira, EXPLICACAO_MAXIMA);
  if (!explicacao) return recusa('longa');
  const conhecidas = palavrasConhecidas(contexto.conhecidas);
  if (TEM_PRECO.some((r) => r.test(bruto)) || PRECO_SEM_REAIS.some((r) => r.test(bruto))) return recusa('preco');
  if (bruto.split(/(?<=[.!?;])\s+/).some((frase) => (PORCENTO.test(frase) && FALA_DE_PRECO.test(frase)) || porcentoDePreco(frase))) return recusa('preco');
  if (contaDePreco(bruto, conhecidas)) return recusa('preco');
  if (EMPURRA.some((r) => r.test(bruto)) || mandaEscolher(bruto)) return recusa('empurra');
  if (NORMA.some((r) => r.test(bruto))) return recusa('norma');
  if (SIMBOLO_DE_MARCA.test(bruto) || nomeDeFora(bruto, conhecidas) || marcaEmMinuscula(bruto, conhecidas)) return recusa('marca');
  return { ok: true, explicacao, opcao: duvidaPedeEscolha(contexto.duvida) ? null : opcao, aviso: '' };
}

// ───────────────────────── o que volta: como a pessoa quer a planta ─────────────────────────

/** As preferências de planta que valem sim ou não (as mesmas de gerarPlantas, js/nucleo/planta.js). */
export const PREFERENCIAS_DA_PLANTA = Object.freeze(['cozinhaIntegrada', 'garagemNaFrente', 'suiteNoFundo', 'espelhar']);
/** Por onde é a entrada da casa: os únicos valores de "entradaPelo". */
export const ENTRADAS_DA_PLANTA = Object.freeze(['frente', 'lado']);
/** Texto de quando a IA não achou nenhuma preferência de planta no que a pessoa escreveu ou falou. */
export const SEM_PREFERENCIA_DA_PLANTA = 'A IA não achou no texto nada sobre a planta.';

/**
 * Confere como a IA entendeu o pedido da planta ("quero cozinha americana e a suíte no fundo").
 * Só passam as chaves conhecidas: as de PREFERENCIAS_DA_PLANTA com true ou false, e "entradaPelo" com um valor de
 * ENTRADAS_DA_PLANTA. null (ou a chave ausente) é "o texto não diz". Chave desconhecida, texto no lugar de sim/não,
 * número, lista, objeto ou valor fora da lista são descartados (contam em `descartados`). Nada de texto da IA passa
 * adiante: a saída só tem true, false, 'frente' ou 'lado'. A IA não desenha nem escolhe a opção (só entende o
 * pedido): a planta sai das regras do app.
 * @param {unknown} resposta o JSON que a IA devolveu ({...} ou {preferencias: {...}})
 * @returns {{ok: true, preferencias: object, lidas: string[], descartados: number, aviso: string}
 *   | {ok: false, aviso: string, descartados?: number}}
 *   lidas: as chaves que vieram da IA (a tela marca "lido pela IA, confira" nelas)
 */
export function validarPlanta(resposta) {
  if (!objeto(resposta)) return { ok: false, aviso: TEXTOS_DA_IA.foraDoFormato };
  const fonte = objeto(resposta.preferencias) ? resposta.preferencias : resposta;
  const preferencias = {};
  const lidas = [];
  let descartados = 0;
  for (const [chave, valor] of Object.entries(fonte)) {
    if (valor === null || valor === undefined) continue;
    if (PREFERENCIAS_DA_PLANTA.includes(chave) && typeof valor === 'boolean') {
      preferencias[chave] = valor;
      lidas.push(chave);
    } else if (chave === 'entradaPelo' && typeof valor === 'string' && ENTRADAS_DA_PLANTA.includes(valor)) {
      preferencias.entradaPelo = valor;
      lidas.push(chave);
    } else if (!(chave === 'preferencias' && fonte === resposta)) {
      descartados += 1;
    }
  }
  if (!lidas.length) return { ok: false, aviso: descartados ? TEXTOS_DA_IA.partesDescartadas : SEM_PREFERENCIA_DA_PLANTA, descartados };
  return { ok: true, preferencias, lidas, descartados, aviso: descartados ? TEXTOS_DA_IA.partesDescartadas : '' };
}

// ───────────────────────── Marco 6: o jeito de cobrar do profissional ─────────────────────────
// O que VAI: o texto do profissional sem CPF, CNPJ, telefone, e-mail, chave Pix, número de registro, o nome dele e o
// que vem depois de senha, código ou PIN. Os valores em dinheiro ficam: são o que a IA precisa ler.
// O que VOLTA: só o campo "cobrancas"; cada forma de cobrar da lista fechada de dados/rede.json; cada valor precisa
// estar escrito no texto (a IA nunca inventa preço) e dentro da faixa da forma; o resto sai.

import {
  textoParaIA as textoDoProfissionalSemContato, validarCobrancasDaIA as conferirCobrancasDaIA,
  temContato as temContatoDoProfissional, LIMITES as LIMITES_DO_PROFISSIONAL,
} from './profissionais.js';

/** Textos desta leitura (a tela junta "Usei as regras do app." quando a IA não serviu). */
export const TEXTOS_DO_CADASTRO_PROFISSIONAL = Object.freeze({
  semTexto: 'Escreva ou fale como você cobra primeiro.',
  semCobranca: 'A IA não achou no texto um jeito de cobrar com valor.',
  semFormas: 'Não deu para abrir as formas de cobrar do app.',
});

/** Os únicos campos da resposta e de cada forma de cobrar. Campo a mais recusa a resposta (ou a forma). */
export const CAMPOS_DO_CADASTRO_PROFISSIONAL = Object.freeze(['cobrancas']);
export const CAMPOS_DA_COBRANCA_DA_IA = Object.freeze(['forma', 'valorMin', 'valorMax', 'percentual', 'percentualMax', 'aCombinar', 'observacao']);

// "Me chamo …", "meu nome é …", "aqui é o …": o nome que a pessoa disse de si (mesmo que não seja o do cadastro) sai
// antes de ir para a IA. Depois de "sou o/a", só sai palavra com letra maiúscula ("sou o pedreiro" fica).
const APRESENTACAO = /((?:^|[^\p{L}])(?:me chamo|meu nome (?:é|e)|aqui (?:é|e) (?:o|a)|quem fala (?:é|e)(?: (?:o|a))?|pode me chamar de)\s+)([^.,;:!?\n]+)/giu;
const APRESENTACAO_COM_MAIUSCULA = /((?:^|[^\p{L}])(?:eu )?sou (?:o|a)\s+)(\p{Lu}[\p{L}'’-]*(?:\s+(?:d[aeo]s?\s+)?\p{Lu}[\p{L}'’-]*){0,3})/gu;
const PARA_O_NOME = new Set(['e', 'cobro', 'cobra', 'cobramos', 'faço', 'faco', 'fazemos', 'trabalho', 'trabalhamos', 'sou', 'tenho', 'atendo', 'moro', 'aqui', 'com', 'pra', 'para', 'no', 'na', 'em', 'meu', 'minha', 'o', 'a']);

function semApresentacao(texto) {
  let t = texto.replace(APRESENTACAO, (trecho, antes, resto) => {
    const palavras = resto.split(/(\s+)/);
    let tirou = 0;
    let i = 0;
    for (; i < palavras.length; i += 1) {
      const p = palavras[i];
      if (/^\s+$/.test(p) || !p) continue;
      if (tirou >= 4 || PARA_O_NOME.has(p.toLocaleLowerCase('pt-BR')) || /\d/.test(p)) break;
      tirou += 1;
    }
    if (!tirou) return trecho;
    return `${antes}${REMOVIDO} ${palavras.slice(i).join('').trimStart()}`.trimEnd();
  });
  t = t.replace(APRESENTACAO_COM_MAIUSCULA, (trecho, antes) => `${antes}${REMOVIDO}`);
  return t;
}

// Nomes de outras pessoas (clientes, vizinhos) também não vão: a IA aqui só lê as cobranças, então nenhum nome próprio
// faz falta. Sai toda palavra com inicial maiúscula que não está no começo da frase (e as que vêm grudadas nela), toda
// sequência de duas ou mais no começo da frase, e o que vem depois de Seu, Dona, Sr., Sra., Dr., Dra. e "cliente".
// Ficam as palavras de cobrança (uma lista escrita "Valores: Diária 250, Empreitada a combinar" continua legível).
// Nome de cidade também sai: a IA não devolve cidade.
const MARCA_DE_NOME = '[nome]';
const PALAVRA_DO_TEXTO = /\p{L}[\p{L}'’]*(?:-\p{L}[\p{L}'’]*)*/gu;
const LIGA_NOME = new Set(['de', 'da', 'do', 'das', 'dos', "d'", 'e']);
const ANTES_DO_NOME = new Set(['seu', 'dona', 'sr', 'sra', 'srta', 'dr', 'dra', 'doutor', 'doutora', 'senhor', 'senhora', 'cliente', 'clientes']);
// Depois destes, mesmo em letra minúscula (a fala chega sem maiúscula: "a obra da dona maria").
const ANTES_DO_NOME_FORTE = new Set(['dona', 'sr', 'sra', 'srta', 'dr', 'dra']);
const NAO_E_NOME = new Set([
  'cobro', 'cobra', 'cobramos', 'faco', 'fazemos', 'diaria', 'diarias', 'hora', 'horas', 'metro', 'metros', 'peca', 'pecas',
  'ponto', 'pontos', 'projeto', 'projetos', 'empreitada', 'empreitadas', 'visita', 'visitas', 'mes', 'meses', 'mensal',
  'mensalidade', 'obra', 'obras', 'servico', 'servicos', 'reais', 'real', 'mil', 'preco', 'precos', 'valor', 'valores',
  'combinar', 'material', 'materiais', 'mao', 'administracao', 'percentual', 'porcentagem', 'cento', 'consulta',
  'orcamento', 'laudo', 'vistoria', 'instalacao', 'manutencao', 'reforma', 'construcao', 'acompanhamento',
]);

// semAcento: a mesma de cima (sem acento e minúscula), usada também pelo filtro de nomes da rede.

/** A palavra que começa em `i` abre uma frase? (início do texto, ou depois de . ! ? … : ; ou quebra de linha) */
function abreFrase(texto, i) {
  const antes = texto.slice(0, i).replace(/[\s"'“”‘’(\[«»•*–—-]+$/u, '');
  return !antes || /[.!?…:;\n]$/u.test(antes);
}

function semNomesProprios(texto) {
  const palavras = [...texto.matchAll(PALAVRA_DO_TEXTO)].map((m) => ({ p: m[0], i: m.index, fim: m.index + m[0].length, nome: false }));
  const maiuscula = (w) => /^\p{Lu}\p{Ll}/u.test(w.p) && !NAO_E_NOME.has(semAcento(w.p));
  const grudada = (a, b) => /^\s+$/u.test(texto.slice(a.fim, b.i));
  const depoisDoTitulo = (k) => {
    const a = palavras[k - 1];
    if (!a || !ANTES_DO_NOME.has(semAcento(a.p))) return null;
    return /^\.?\s+$/u.test(texto.slice(a.fim, palavras[k].i)) ? semAcento(a.p) : null;
  };
  for (let k = 0; k < palavras.length; k += 1) {
    const w = palavras[k];
    const titulo = depoisDoTitulo(k);
    if (maiuscula(w)) {
      // No começo da frase, sozinha, é só a primeira palavra ("Cobro 250…"); com outra grudada, é nome ("Maria Silva…").
      const proxima = palavras[k + 1];
      w.nome = Boolean(titulo) || !abreFrase(texto, w.i) || Boolean(proxima && grudada(w, proxima) && maiuscula(proxima));
    } else if (titulo && ANTES_DO_NOME_FORTE.has(titulo) && !LIGA_NOME.has(semAcento(w.p)) && !PARA_O_NOME.has(semAcento(w.p))
      && !NAO_E_NOME.has(semAcento(w.p))) {
      // "dona maria silva": até 3 palavras em minúscula depois de dona, sr., sra., dr., dra.
      w.nome = true;
      for (let j = k + 1; j < Math.min(palavras.length, k + 3); j += 1) {
        const x = palavras[j];
        const l = semAcento(x.p);
        if (!grudada(palavras[j - 1], x) || LIGA_NOME.has(l) || PARA_O_NOME.has(l) || NAO_E_NOME.has(l)) break;
        x.nome = true;
      }
    }
  }
  // Junta cada sequência de nome (com "de", "da", "e" no meio) numa marca só.
  let saida = '';
  let desde = 0;
  for (let k = 0; k < palavras.length; k += 1) {
    if (!palavras[k].nome) continue;
    let fim = k;
    for (let j = k + 1; j < palavras.length; j += 1) {
      if (!grudada(palavras[j - 1], palavras[j])) break;
      if (palavras[j].nome) {
        fim = j;
        continue;
      }
      if (LIGA_NOME.has(semAcento(palavras[j].p)) && palavras[j + 1] && palavras[j + 1].nome && grudada(palavras[j], palavras[j + 1])) continue;
      break;
    }
    saida += texto.slice(desde, palavras[k].i) + MARCA_DE_NOME;
    desde = palavras[fim].fim;
    k = fim;
  }
  return saida + texto.slice(desde);
}

/**
 * O texto do profissional pronto para a IA: sem contato, documento, registro e nome (profissionais.textoParaIA), sem o
 * que vem depois de senha, código ou PIN, e sem nome de outras pessoas (clientes, vizinhos: veja semNomesProprios).
 * Corta em TEXTO_MAXIMO.
 * @param {unknown} texto
 * @param {{nomes?: string[], registro?: object|string}} [opcoes] o nome e o registro do próprio cadastro
 * @returns {string}
 */
export function textoDoProfissionalParaIA(texto, opcoes = {}) {
  let t = String(texto ?? '').slice(0, TEXTO_MAXIMO).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ');
  t = semApresentacao(t);
  t = textoDoProfissionalSemContato(t, { nomes: opcoes.nomes, registro: opcoes.registro });
  t = t.replace(DEPOIS_DA_SENHA, (trecho, palavra, meio, sinal) => `${palavra}${meio}${sinal}${REMOVIDO}`);
  t = t.replace(NUMERO_DEPOIS_DA_SENHA, (trecho, palavra, espaco, valor) => (valor === REMOVIDO ? trecho : `${palavra}${espaco}${REMOVIDO}`));
  t = semNomesProprios(t);
  return t.replace(/\[nome\](?:[\s,-]*(?:e\s+)?\[nome\])+/g, MARCA_DE_NOME)
    .replace(/\[removido\](?:[\s.,-]*\[removido\])+/g, REMOVIDO).replace(/[ \t]+/g, ' ').trim();
}

/**
 * Os números que o texto do profissional diz, em reais (ou pontos): os de numerosDaFrase e mais "3 mil" (3000) e
 * "3k" (3000).
 * @param {unknown} texto
 * @returns {number[]}
 */
export function numerosDoProfissional(texto) {
  const t = String(texto ?? '');
  const saida = [...numerosDaFrase(t)];
  for (const m of t.matchAll(/(?<![\d.,])(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:mil(?![\p{L}])|k(?![\p{L}]))/giu)) {
    const n = Number(m[1].replace(',', '.'));
    if (Number.isFinite(n)) saida.push(Math.round(n * 1000 * 100) / 100);
  }
  return saida;
}

function observacaoDaIA(valor) {
  const t = textoLimpo(typeof valor === 'string' ? valor : '', LIMITES_DO_PROFISSIONAL.observacao);
  if (!t || /[<>{}]|https?:|www\./i.test(t) || temContatoDoProfissional(t)) return '';
  return t;
}

/**
 * Confere o jeito de cobrar que a IA leu do texto do profissional.
 * @param {unknown} resposta o JSON que a IA devolveu: { cobrancas: [{ forma, valorMin, valorMax (reais), percentual,
 *   percentualMax, aCombinar, observacao }] }
 * @param {{rede: object, texto: string}} contexto dados/rede.json e o texto que foi para a IA
 * @returns {{ok: true, cobrancas: object[], descartadas: number, aviso: string} | {ok: false, aviso: string}}
 *   cobrancas: no formato do cadastro (valores em centavos), já dentro da faixa de cada forma
 */
export function validarCadastroProfissional(resposta, contexto = {}) {
  const recusa = (aviso) => ({ ok: false, aviso });
  const rede = contexto.rede;
  const formas = rede && Array.isArray(rede.formasDeCobrar) ? rede.formasDeCobrar : [];
  if (!formas.length) return recusa(TEXTOS_DO_CADASTRO_PROFISSIONAL.semFormas);
  if (!objeto(resposta)) return recusa(TEXTOS_DA_IA.foraDoFormato);
  if (Object.keys(resposta).some((campo) => !CAMPOS_DO_CADASTRO_PROFISSIONAL.includes(campo))) return recusa(TEXTOS_DA_IA.foraDoFormato);
  if (!Array.isArray(resposta.cobrancas)) return recusa(TEXTOS_DA_IA.foraDoFormato);
  const numeros = numerosDoProfissional(contexto.texto);
  const noTexto = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && numeros.some((n) => igual(n, v));
  const lista = resposta.cobrancas.slice(0, LIMITES_DO_PROFISSIONAL.cobrancas);
  let descartadas = resposta.cobrancas.length - lista.length;
  const candidatas = [];
  for (const bruta of lista) {
    if (!objeto(bruta) || Object.keys(bruta).some((campo) => !CAMPOS_DA_COBRANCA_DA_IA.includes(campo))) {
      descartadas += 1;
      continue;
    }
    const forma = formas.find((f) => f && f.id === bruta.forma);
    const combinar = bruta.aCombinar;
    if (!forma || (combinar !== undefined && combinar !== null && typeof combinar !== 'boolean')) {
      descartadas += 1;
      continue;
    }
    const observacao = observacaoDaIA(bruta.observacao);
    if (forma.valor === 'percentual') {
      const p = bruta.percentual;
      const pm = bruta.percentualMax ?? null;
      if (!Number.isInteger(p) || !noTexto(p) || (pm !== null && (!Number.isInteger(pm) || !noTexto(pm)))) {
        descartadas += 1;
        continue;
      }
      candidatas.push({ forma: forma.id, percentual: p, ...(pm !== null && pm !== p ? { percentualMax: pm } : {}), observacao });
      continue;
    }
    const min = bruta.valorMin ?? null;
    const max = bruta.valorMax ?? null;
    if (combinar === true && min === null && max === null) {
      candidatas.push({ forma: forma.id, valorMin: null, valorMax: null, aCombinar: true, observacao });
      continue;
    }
    if ((min === null && max === null) || (min !== null && !noTexto(min)) || (max !== null && !noTexto(max))) {
      descartadas += 1;
      continue;
    }
    candidatas.push({ forma: forma.id, valorMin: min === null ? null : Math.round(min * 100), valorMax: max === null ? null : Math.round(max * 100), observacao });
  }
  const conferidas = conferirCobrancasDaIA(candidatas, { rede });
  descartadas += conferidas.descartadas;
  if (!conferidas.cobrancas.length) return recusa(TEXTOS_DO_CADASTRO_PROFISSIONAL.semCobranca);
  return { ok: true, cobrancas: conferidas.cobrancas, descartadas, aviso: descartadas ? TEXTOS_DA_IA.partesDescartadas : '' };
}

// ───────────────────────── a busca da rede pela barra (Marco 6) ─────────────────────────
// "preciso de um eletricista em Goiás", "quero falar com um arquiteto": a IA só diz QUAIS profissões da lista FECHADA
// (dados/profissoes.json) e quais estados o texto cita. Ela lê; não recomenda, não escolhe profissional e não fala de
// preço (decisão do dono: "a IA tem que ser explicativa, não sugestiva"). O texto vai sem contato, documento e nome
// (textoDoProfissionalParaIA).

/** Os únicos campos da resposta da busca. */
export const CAMPOS_DA_BUSCA_DA_REDE = Object.freeze(['profissoes', 'estados']);
/** No máximo quantas profissões e quantos estados a busca aceita da IA. */
export const LIMITES_DA_BUSCA_DA_REDE = Object.freeze({ profissoes: 3, estados: 2 });

/** Textos desta leitura. */
export const TEXTOS_DA_BUSCA_DA_REDE = Object.freeze({
  semTexto: 'Escreva quem você procura.',
  nada: 'A IA não achou no texto uma profissão da lista.',
});

/**
 * Confere a resposta da IA para a busca da rede: só chaves da lista de profissões e siglas de estado; o resto sai.
 * @param {unknown} resposta o JSON da IA: { profissoes: string[], estados: string[] }
 * @param {{profissoes: object|object[]}} contexto dados/profissoes.json (ou a lista)
 * @returns {{ok: true, ids: string[], ufs: string[], descartadas: number, aviso: string} | {ok: false, aviso: string}}
 */
export function validarBuscaDaRede(resposta, contexto = {}) {
  const recusa = (aviso) => ({ ok: false, aviso });
  const base = contexto.profissoes;
  const lista = Array.isArray(base) ? base : (base && Array.isArray(base.profissoes) ? base.profissoes : []);
  const chaves = new Set(lista.filter((p) => p && typeof p.id === 'string').map((p) => p.id));
  if (!chaves.size || !objeto(resposta)) return recusa(TEXTOS_DA_IA.foraDoFormato);
  if (Object.keys(resposta).some((campo) => !CAMPOS_DA_BUSCA_DA_REDE.includes(campo))) return recusa(TEXTOS_DA_IA.foraDoFormato);
  const profissoes = resposta.profissoes ?? [];
  const estados = resposta.estados ?? [];
  if (!Array.isArray(profissoes) || !Array.isArray(estados)) return recusa(TEXTOS_DA_IA.foraDoFormato);
  let descartadas = 0;
  const ids = [];
  for (const id of profissoes) {
    if (typeof id === 'string' && chaves.has(id) && !ids.includes(id) && ids.length < LIMITES_DA_BUSCA_DA_REDE.profissoes) ids.push(id);
    else descartadas += 1;
  }
  const ufs = [];
  for (const uf of estados) {
    if (typeof uf === 'string' && UFS.includes(uf) && !ufs.includes(uf) && ufs.length < LIMITES_DA_BUSCA_DA_REDE.estados) ufs.push(uf);
    else descartadas += 1;
  }
  if (!ids.length && !ufs.length) return recusa(TEXTOS_DA_BUSCA_DA_REDE.nada);
  return { ok: true, ids, ufs, descartadas, aviso: descartadas ? TEXTOS_DA_IA.partesDescartadas : '' };
}
