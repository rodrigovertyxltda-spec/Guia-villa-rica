// Senha de liberação: confere a senha que destrava um pedido de Tijolos ou de plano enquanto o pagamento de
// verdade (Pix e cartão) não está ligado. Regras puras: sem tela, sem banco, sem rede; o relógio chega por parâmetro.
//
// No app fica só o resultado de PBKDF2-SHA256 da senha, com sal e pelo menos 600 mil iterações (campo "liberacao"
// de dados/instalacao.json). A senha em si não está em nenhum arquivo. Antes de conferir, a senha perde os espaços
// das pontas e vai para minúsculas.
//
// É uma conferência feita no aparelho: serve para ter o fluxo de compra completo, não é proteção de verdade.
// Quem tem o aparelho na mão consegue contornar. A senha só destrava; ninguém é cobrado.

/** Menor número de iterações aceito. */
export const MINIMO_DE_ITERACOES = 600000;

/** Quantos erros seguidos fazem o app pedir para esperar. */
export const MAXIMO_DE_ERROS = 5;

/** Quanto tempo de espera depois dos erros seguidos, em segundos. */
export const ESPERA_EM_SEGUNDOS = 30;

const MS_POR_SEGUNDO = 1000;
const HEX = /^(?:[0-9a-f]{2})+$/;

/** Estado de quem ainda não errou nenhuma vez. */
export const SEM_TENTATIVAS = Object.freeze({ erros: 0, liberaEm: 0 });

/** Deixa a senha do jeito que ela é conferida: sem espaços nas pontas e em minúsculas. */
export function normalizarSenha(senha) {
  return String(senha ?? '').trim().toLowerCase();
}

/**
 * O campo "liberacao" está no formato combinado? { sal (hex), iteracoes (>= 600000), resultado (hex) }
 * @param {any} liberacao
 * @returns {boolean} false para null (pagamento ainda não disponível) e para qualquer coisa fora do formato
 */
export function liberacaoValida(liberacao) {
  if (!liberacao || typeof liberacao !== 'object') return false;
  const { sal, iteracoes, resultado } = liberacao;
  return typeof sal === 'string' && HEX.test(sal) && typeof resultado === 'string' && HEX.test(resultado)
    && Number.isInteger(iteracoes) && iteracoes >= MINIMO_DE_ITERACOES;
}

function deHex(texto) {
  const bytes = new Uint8Array(texto.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(texto.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function paraHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function cifraPadrao() {
  return globalThis.crypto && globalThis.crypto.subtle ? globalThis.crypto.subtle : null;
}

/** true se este navegador consegue conferir a senha (precisa de endereço seguro). */
export function consegueConferir(subtle = cifraPadrao()) {
  return Boolean(subtle && typeof subtle.importKey === 'function' && typeof subtle.deriveBits === 'function');
}

/**
 * PBKDF2-SHA256 de um texto exatamente como veio (sem normalizar), em hexadecimal.
 * É a conta única do app para senha e código: a senha de liberação e o código de acesso (js/acesso.js) usam esta.
 * @param {string} texto
 * @param {string} sal em hexadecimal
 * @param {number} iteracoes
 * @param {number} bytes tamanho do resultado
 * @param {SubtleCrypto} [subtle]
 * @returns {Promise<string>}
 */
export async function derivarTexto(texto, sal, iteracoes, bytes, subtle = cifraPadrao()) {
  const chave = await subtle.importKey('raw', new TextEncoder().encode(String(texto ?? '')), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deHex(sal), iterations: iteracoes }, chave, bytes * 8);
  return paraHex(bits);
}

/**
 * Calcula o resultado de PBKDF2-SHA256 da senha (já normalizada aqui dentro), em hexadecimal.
 * @param {string} senha
 * @param {string} sal em hexadecimal
 * @param {number} iteracoes
 * @param {number} bytes tamanho do resultado
 * @param {SubtleCrypto} [subtle]
 * @returns {Promise<string>}
 */
export async function derivar(senha, sal, iteracoes, bytes, subtle = cifraPadrao()) {
  return derivarTexto(normalizarSenha(senha), sal, iteracoes, bytes, subtle);
}

/**
 * O texto (já normalizado por quem chama) dá o resultado guardado? Compara sem parar no primeiro byte diferente.
 * Não confere o mínimo de iterações: isso é de quem chama (a senha de liberação exige 600 mil; veja conferirSenha).
 * Sem texto, guardado fora do formato ou sem como conferir: false.
 * @param {string} texto
 * @param {{sal: string, iteracoes: number, resultado: string}} guardado
 * @param {SubtleCrypto} [subtle]
 * @returns {Promise<boolean>}
 */
export async function conferirResultado(texto, guardado, subtle = cifraPadrao()) {
  if (typeof texto !== 'string' || !texto || !guardado || typeof guardado !== 'object' || !consegueConferir(subtle)) return false;
  const { sal, iteracoes, resultado: esperado } = guardado;
  if (typeof sal !== 'string' || !HEX.test(sal) || typeof esperado !== 'string' || !HEX.test(esperado) || !Number.isInteger(iteracoes) || iteracoes < 1) return false;
  const obtido = await derivarTexto(texto, sal, iteracoes, esperado.length / 2, subtle);
  let diferenca = obtido.length ^ esperado.length;
  for (let i = 0; i < obtido.length; i += 1) diferenca |= obtido.charCodeAt(i) ^ esperado.charCodeAt(i % esperado.length);
  return diferenca === 0;
}

/**
 * A senha digitada é a senha de liberação?
 * Sem "liberacao" válida, sem senha ou sem como conferir, a resposta é sempre false: nada é liberado.
 * @param {string} senha como foi digitada
 * @param {{sal: string, iteracoes: number, resultado: string}|null} liberacao campo de dados/instalacao.json
 * @param {SubtleCrypto} [subtle]
 * @returns {Promise<boolean>}
 */
export async function conferirSenha(senha, liberacao, subtle = cifraPadrao()) {
  if (!liberacaoValida(liberacao)) return false;
  return conferirResultado(normalizarSenha(senha), liberacao, subtle);
}

/**
 * Lê o estado das tentativas guardado no aparelho. Qualquer coisa estranha vale como "nenhum erro".
 * @param {any} bruto
 * @returns {{erros: number, liberaEm: number}} liberaEm: instante (ms) em que a espera acaba; 0 = sem espera
 */
export function lerTentativas(bruto) {
  if (!bruto || typeof bruto !== 'object') return SEM_TENTATIVAS;
  const erros = Number.isInteger(bruto.erros) && bruto.erros > 0 ? Math.min(bruto.erros, MAXIMO_DE_ERROS) : 0;
  const liberaEm = Number.isFinite(bruto.liberaEm) && bruto.liberaEm > 0 ? Math.round(bruto.liberaEm) : 0;
  return { erros, liberaEm };
}

/**
 * Quantos segundos ainda falta esperar (0 = pode tentar).
 * A espera nunca passa de 30 segundos: se o relógio do aparelho voltou para trás e a conta daria mais que isso,
 * a espera vale 30 segundos (nem some, nem prende ninguém por mais tempo). Para a espera não ficar em 30
 * enquanto o relógio não alcança, quem guarda as tentativas usa ancorarEspera antes.
 * @param {{erros: number, liberaEm: number}} tentativas
 * @param {number} agoraMs
 * @returns {number}
 */
export function esperaRestante(tentativas, agoraMs) {
  const { liberaEm } = lerTentativas(tentativas);
  const falta = liberaEm - agoraMs;
  if (!(falta > 0)) return 0;
  return Math.ceil(Math.min(falta, ESPERA_EM_SEGUNDOS * MS_POR_SEGUNDO) / MS_POR_SEGUNDO);
}

/**
 * Relógio que voltou para trás: a espera passa a acabar 30 segundos depois de agora (e não no instante
 * antigo, que ficou longe demais). Sem espera, ou com espera de até 30 segundos, nada muda.
 * @param {{erros: number, liberaEm: number}} tentativas
 * @param {number} agoraMs
 * @returns {{erros: number, liberaEm: number}}
 */
export function ancorarEspera(tentativas, agoraMs) {
  const lidas = lerTentativas(tentativas);
  const maximo = agoraMs + ESPERA_EM_SEGUNDOS * MS_POR_SEGUNDO;
  return lidas.liberaEm > maximo ? { erros: lidas.erros, liberaEm: maximo } : lidas;
}

/**
 * Registra uma senha errada. No quinto erro seguido começa a espera de 30 segundos e a contagem recomeça.
 * @param {{erros: number, liberaEm: number}} tentativas
 * @param {number} agoraMs
 * @returns {{tentativas: {erros: number, liberaEm: number}, motivo: 'senha-errada'|'espere', espera: number}}
 */
export function aposErro(tentativas, agoraMs) {
  const erros = lerTentativas(tentativas).erros + 1;
  if (erros >= MAXIMO_DE_ERROS) {
    return { tentativas: { erros: 0, liberaEm: agoraMs + ESPERA_EM_SEGUNDOS * MS_POR_SEGUNDO }, motivo: 'espere', espera: ESPERA_EM_SEGUNDOS };
  }
  return { tentativas: { erros, liberaEm: 0 }, motivo: 'senha-errada', espera: 0 };
}

/** Senha certa: a contagem de erros zera. */
export function aposAcerto() {
  return SEM_TENTATIVAS;
}
