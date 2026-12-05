// O aparelho em que o app está aberto: é iPhone? O app está instalado na tela inicial?
// Serve para o aviso da seção 7.1 (no iPhone, o Safari apaga os dados de site que não foi instalado depois de
// alguns dias sem uso) e para a linha "Instalado" das Configurações.

import * as dados from './dados.js';

/** Chave local (goi-aviso-iphone) de quem já viu o aviso e escolheu continuar no navegador. */
export const CHAVE_DO_AVISO_DO_IPHONE = 'aviso-iphone';

/**
 * É iPhone (ou iPad)? Pelo agente de usuário, ou pelo iPad que se apresenta como Mac com tela de toque.
 * @param {{userAgent?: string, platform?: string, maxTouchPoints?: number}} [nav]
 * @returns {boolean}
 */
export function ehIphone(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  const ua = String((nav && nav.userAgent) || '');
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return Boolean(nav && nav.platform === 'MacIntel' && Number(nav.maxTouchPoints) > 1);
}

/**
 * O app foi aberto pelo ícone da tela inicial (modo instalado)?
 * No iPhone: navigator.standalone. Nos outros: a consulta de mídia "display-mode: standalone".
 * @returns {boolean}
 */
export function instalado() {
  try {
    if (typeof navigator !== 'undefined' && navigator.standalone === true) return true;
  } catch { /* segue para a consulta de mídia */ }
  try {
    return typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
}

/**
 * O aviso "Instale na tela inicial" precisa aparecer agora? Só no primeiro acesso em iPhone fora do modo
 * instalado, antes de existir qualquer dado neste aparelho, e só até a pessoa escolher continuar no navegador.
 * @returns {Promise<boolean>}
 */
export async function precisaDoAvisoDoIphone() {
  if (!ehIphone() || instalado() || dados.local.ler(CHAVE_DO_AVISO_DO_IPHONE) === 'visto') return false;
  try {
    return (await dados.totalDeDocumentos()) === 0;
  } catch {
    return false;
  }
}

/** A pessoa escolheu continuar no navegador: o aviso não volta neste aparelho. */
export function continuarNoNavegador() {
  dados.local.gravar(CHAVE_DO_AVISO_DO_IPHONE, 'visto');
}
