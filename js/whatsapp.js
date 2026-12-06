// WhatsApp por link: https://wa.me/<número>?text=<mensagem>.
// - número só com dígitos, no formato 55 + DDD + número, sempre digitado pelo usuário;
// - texto com encodeURIComponent;
// - o link NÃO é montado se o texto tiver qualquer dado sensível passado por quem chama (CPF, Pix, endereço);
// - a abertura passa por um ponto só (abrir), que os testes conseguem interceptar.
// Só convite, cotação e lembrete saem por aqui.

const BASE = 'https://wa.me/';
const CPF_FORMATADO = /\d{3}\.\d{3}\.\d{3}-\d{2}/;
const CNPJ_FORMATADO = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/;

function soDigitos(texto) {
  return String(texto ?? '').replace(/\D/g, '');
}

/**
 * O que foi digitado tem jeito de celular? Só dígitos, espaços, parênteses, ponto, hífen e um "+" no começo.
 * Recusa letras, "+" de outro país (só +55) e o formato de CPF (000.000.000-00) ou de CNPJ.
 * @param {unknown} numero
 * @returns {boolean}
 */
export function temJeitoDeCelular(numero) {
  const t = String(numero ?? '').trim();
  if (!/^\+?[\d\s().-]*$/.test(t)) return false;
  if (t.startsWith('+') && !/^\+\s*\(?\s*55/.test(t)) return false;
  return !CPF_FORMATADO.test(t) && !CNPJ_FORMATADO.test(t);
}

/**
 * Número no formato do link: 55 + DDD + número, só dígitos.
 * @returns {string|null} null se o número não tem DDD e número válidos
 */
export function numeroDoLink(numero) {
  if (!temJeitoDeCelular(numero)) return null;
  let d = soDigitos(numero);
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  else if (d.length === 12 && d.startsWith('0')) d = d.slice(1); // zero de discagem antes do DDD
  if (d.length !== 10 && d.length !== 11) return null;
  return `55${d}`;
}

function escaparParaRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Texto para comparar: sem acento, sem pontuação, minúsculo e com um espaço só entre as palavras. */
function normalizado(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Sequência solta de 11 ou 14 dígitos: tem jeito de CPF ou CNPJ sem pontos (como em privacidade.semDocumentos).
const DOCUMENTO_SEM_PONTOS = /(?<!\d)(?:\d{11}|\d{14})(?!\d)/;
const ENDERECO_WEB = /https?:\/\/\S+/g;

/**
 * Procura dado sensível dentro de um texto.
 * - CPF ou CNPJ com pontos, e sequência solta de 11 ou 14 dígitos (fora de endereço web): sempre é documento.
 * - Cada valor da lista: o texto exato e o texto normalizado (sem acento, pontuação nem maiúsculas, com os espaços
 *   juntados: "rua exemplo 100" acha "Rua Exemplo, 100").
 * - Valores com 5 dígitos ou mais: os mesmos dígitos com ou sem pontuação no meio (um CPF com ou sem pontos);
 *   celular com o 55 do país ou sem ele (a chave Pix "+55 00 00000-0000" acha "00 00000-0000" e o contrário).
 * @param {string} texto
 * @param {string[]} sensiveis valores que não podem aparecer
 * @returns {boolean}
 */
export function temDadoSensivel(texto, sensiveis = []) {
  const alvo = String(texto ?? '');
  const baixo = alvo.toLowerCase();
  if (CPF_FORMATADO.test(alvo) || CNPJ_FORMATADO.test(alvo)) return true;
  if (DOCUMENTO_SEM_PONTOS.test(alvo.replace(ENDERECO_WEB, ' '))) return true;
  const alvoNormalizado = ` ${normalizado(alvo)} `;
  for (const bruto of sensiveis || []) {
    const valor = String(bruto ?? '').trim();
    if (valor.length < 3) continue;
    if (baixo.includes(valor.toLowerCase())) return true;
    const valorNormalizado = normalizado(valor);
    if (valorNormalizado.length >= 3 && alvoNormalizado.includes(` ${valorNormalizado} `)) return true;
    let d = soDigitos(valor);
    if (d.length >= 5 && d.length >= valor.replace(/[\s.\-/()+]/g, '').length) {
      // Celular com o 55 do país (12 ou 13 dígitos): procura com ou sem o 55.
      if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
      const pais = d.length === 10 || d.length === 11 ? '(?:\\+?55[\\s.\\-/()]*)?' : '';
      const solto = new RegExp(`(?<!\\d)${pais}${d.split('').map(escaparParaRegex).join('[\\s.\\-/()]*')}(?!\\d)`);
      if (solto.test(alvo)) return true;
    }
  }
  return false;
}

/**
 * Monta o link do WhatsApp.
 * @param {{numero: string, texto: string, sensiveis?: string[]}} o
 *   numero: o que o usuário digitou; sensiveis: CPF, chave Pix, endereço e o que mais não pode sair.
 * @returns {{ok: true, link: string, numero: string} | {ok: false, motivo: 'numero-invalido'|'texto-vazio'|'dado-sensivel'}}
 */
export function montarLink(o) {
  const numero = numeroDoLink(o && o.numero);
  if (!numero) return { ok: false, motivo: 'numero-invalido' };
  const texto = String((o && o.texto) ?? '').trim();
  if (!texto) return { ok: false, motivo: 'texto-vazio' };
  if (temDadoSensivel(texto, o.sensiveis)) return { ok: false, motivo: 'dado-sensivel' };
  return { ok: true, link: `${BASE}${numero}?text=${encodeURIComponent(texto)}`, numero };
}

/**
 * Abre um link do WhatsApp em outra aba. É o único ponto do app que abre o WhatsApp.
 * @param {string} link o que montarLink() devolveu
 * @returns {boolean} false se o link não é um link de WhatsApp montado pelo app
 */
export function abrir(link) {
  if (typeof link !== 'string' || !/^https:\/\/wa\.me\/55\d{10,11}\?text=[^\s]+$/.test(link)) return false;
  if (!dentroDoClaude()) {
    globalThis.open(link, '_blank', 'noopener,noreferrer');
    return true;
  }
  // Dentro do Claude a janela nova pode ser barrada: sem janela, a tela mostra a mensagem para copiar
  // (js/compartilhar.js ouve o evento "goi-link-barrado").
  let janela = null;
  try {
    janela = globalThis.open(link, '_blank');
  } catch {
    janela = null;
  }
  if (janela) {
    try {
      janela.opener = null;
    } catch { /* outra origem */ }
    return true;
  }
  let texto = '';
  try {
    texto = new URL(link).searchParams.get('text') || '';
  } catch {
    texto = '';
  }
  globalThis.dispatchEvent(new CustomEvent('goi-link-barrado', { detail: { link, texto: texto ? `${texto}\n\n${link}` : link } }));
  return true;
}

function dentroDoClaude() {
  try {
    return Boolean(globalThis.window && globalThis.claude && typeof globalThis.claude.use === 'function');
  } catch {
    return false;
  }
}

/** Monta e abre de uma vez. Devolve o mesmo que montarLink(). */
export function enviar(o) {
  const r = montarLink(o);
  if (r.ok) abrir(r.link);
  return r;
}

/** Frases prontas para mostrar quando o link não pôde ser montado. */
export const TEXTO_DO_MOTIVO = Object.freeze({
  'numero-invalido': 'Digite o número com DDD.',
  'texto-vazio': 'A mensagem está vazia.',
  'dado-sensivel': 'A mensagem tem CPF, Pix ou endereço. Tire esses dados antes de enviar.',
});
