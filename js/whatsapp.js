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
 * Número no formato do link: 55 + DDD + número, só dígitos.
 * @returns {string|null} null se o número não tem DDD e número válidos
 */
export function numeroDoLink(numero) {
  let d = soDigitos(numero);
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  else if (d.length === 12 && d.startsWith('0')) d = d.slice(1); // zero de discagem antes do DDD
  if (d.length !== 10 && d.length !== 11) return null;
  return `55${d}`;
}

function escaparParaRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Procura dado sensível dentro de um texto.
 * Confere o texto exato (sem ligar para maiúsculas) e, para valores com 5 dígitos ou mais,
 * os mesmos dígitos com ou sem pontuação no meio (um CPF com ou sem pontos, por exemplo).
 * @param {string} texto
 * @param {string[]} sensiveis valores que não podem aparecer
 * @returns {boolean}
 */
export function temDadoSensivel(texto, sensiveis = []) {
  const alvo = String(texto ?? '');
  const baixo = alvo.toLowerCase();
  if (CPF_FORMATADO.test(alvo) || CNPJ_FORMATADO.test(alvo)) return true;
  for (const bruto of sensiveis || []) {
    const valor = String(bruto ?? '').trim();
    if (valor.length < 3) continue;
    if (baixo.includes(valor.toLowerCase())) return true;
    const d = soDigitos(valor);
    if (d.length >= 5 && d.length >= valor.replace(/[\s.\-/()]/g, '').length) {
      const solto = new RegExp(`(?<!\\d)${d.split('').map(escaparParaRegex).join('[\\s.\\-/()]*')}(?!\\d)`);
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
  globalThis.open(link, '_blank', 'noopener,noreferrer');
  return true;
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
