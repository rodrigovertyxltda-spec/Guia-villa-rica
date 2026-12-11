// O pontinho e o botão do espaço na tela inicial (desenho da Comunidade, seções 2.2 e 2.5): ao abrir a tela inicial e
// a cada 5 minutos enquanto ela está aberta, a porta confere o que o botão precisa:
// - sem conta (modo servidor): `GET /ligada`, só se o guardado tem mais de 1 hora (ou não há nada guardado);
// - com conta: `GET /estado`, só se o guardado tem mais de 1 hora; e `GET /novidade` com o botão visível e perfil
//   criado neste aparelho;
// - instalação desligada: nada sai.
// A porta grava as chaves (-ligada, -novidade, -temPerfil) e avisa o botão (aoMudarBotao).
//
// Uso na tela inicial (integração, js/telas/inicio.js):
//   const parar = vigiarNovidade();  // ao montar a tela
//   parar();                         // quando a tela sai
// Também para sozinho quando o endereço deixa de ser a tela inicial.

import { atualizarBotao } from '../comunidade.js';

/** De quanto em quanto tempo a tela inicial aberta confere a novidade. */
export const A_CADA_MS = 5 * 60 * 1000;

const ROTAS_DA_TELA_INICIAL = new Set(['', '#', '#inicio']);

function naTelaInicial() {
  if (typeof location === 'undefined') return true;
  return ROTAS_DA_TELA_INICIAL.has(location.hash || '');
}

/**
 * Começa a conferir agora e a cada 5 minutos. Devolve a função que para (chamar quando a tela inicial sai).
 * @param {{aCadaMs?: number, atualizar?: () => Promise<void>}} [o] aCadaMs e atualizar: só para testes
 * @returns {() => void}
 */
export function vigiarNovidade({ aCadaMs = A_CADA_MS, atualizar = atualizarBotao } = {}) {
  let parado = false;
  let relogio = null;
  let andando = null;

  const conferir = () => {
    if (parado) return;
    if (!naTelaInicial()) {
      parar();
      return;
    }
    if (andando) return; // a conferência anterior ainda não acabou
    andando = Promise.resolve()
      .then(() => atualizar())
      .catch(() => {})
      .finally(() => { andando = null; });
  };

  const aoMudarEndereco = () => {
    if (!naTelaInicial()) parar();
  };

  function parar() {
    if (parado) return;
    parado = true;
    if (relogio) clearInterval(relogio);
    relogio = null;
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('hashchange', aoMudarEndereco);
    }
  }

  conferir();
  relogio = setInterval(conferir, aCadaMs);
  if (relogio && typeof relogio.unref === 'function') relogio.unref();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('hashchange', aoMudarEndereco);
  }
  return parar;
}
