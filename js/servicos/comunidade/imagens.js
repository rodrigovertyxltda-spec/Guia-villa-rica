// Fotos do espaço na tela (desenho da Comunidade, seções 3.1, 4.2 e 7.7): a foto de outra pessoa nunca vai direto do
// servidor para o <img> (o pedido precisa do token). Ela é buscada com o token, guardada no aparelho (até 50 MB no
// total, no máximo 7 dias, sai a menos usada) e entra na tela como endereço blob:, que é solto quando a tela sai.
//
// Este arquivo não fala com o servidor: quem busca é o miolo (servidor ou demonstração), passado em `buscar`.

import * as guarda from './guarda.js';
import { milissegundos } from '../../tempo.js';

/** Os dois tamanhos de cada foto. */
export const TAMANHOS_DA_FOTO = Object.freeze(['grande', 'mini']);

const criadas = new Set();
const buscando = new Map();

/** Chave da foto do servidor no aparelho. */
export function chaveDaFoto(id, tamanho) {
  return `midia/${id}/${tamanho}`;
}

/** Cria o endereço blob: de uma foto (fica na lista para ser solto quando a tela sai). */
export function criarUrl(blob) {
  const url = URL.createObjectURL(blob);
  criadas.add(url);
  return url;
}

/** Solta todos os endereços blob: criados (a tela saiu). */
export function soltarFotos() {
  for (const url of criadas) {
    try { URL.revokeObjectURL(url); } catch { /* já solto */ }
  }
  criadas.clear();
}

/**
 * A foto guardada no aparelho, ou buscada agora (e guardada).
 * @param {string} id id da mídia
 * @param {'grande'|'mini'} tamanho
 * @param {(id: string, tamanho: string) => Promise<Blob>} buscar
 * @param {number} [agoraMs]
 * @returns {Promise<Blob>}
 */
export async function blobDaFoto(id, tamanho, buscar, agoraMs = milissegundos()) {
  const chave = chaveDaFoto(id, tamanho);
  const guardada = await guarda.imagem(chave, agoraMs).catch(() => null);
  if (guardada) return guardada;
  if (buscando.has(chave)) return buscando.get(chave);
  const pedido = (async () => {
    const blob = await buscar(id, tamanho);
    try {
      await guarda.guardarImagem(chave, blob, agoraMs);
      await guarda.arrumarImagens(agoraMs);
    } catch { /* sem guardar: a foto aparece do mesmo jeito */ }
    return blob;
  })();
  buscando.set(chave, pedido);
  try {
    return await pedido;
  } finally {
    buscando.delete(chave);
  }
}

/** Endereço blob: da foto (guardada ou buscada agora). */
export async function urlDaFoto(id, tamanho, buscar, agoraMs = milissegundos()) {
  return criarUrl(await blobDaFoto(id, tamanho, buscar, agoraMs));
}

// A tela muda pelo endereço (#rota): as fotos da tela que saiu são soltas.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('hashchange', soltarFotos);
}
