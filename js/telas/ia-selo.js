// Peças de tela da IA, para as outras telas usarem (decisão do dono, 06/12/2026):
// - seloDaIA / seloDaIAAgora: o selo pequeno "IA ligada" ou "IA desligada", com a linha do motivo (Configurações, Mais).
// - linhaDePrivacidade: a linha que fica perto de todo botão que manda algo para a IA.
// - marcaLidoPelaIA: a marca "lido pela IA, confira", ao lado do que a IA leu, até a pessoa confirmar.
// - linhaDasRegras: a linha curta "Lido pelas regras do app." quando a leitura foi feita sem a IA.
// - pensando / pensandoEm: o "Pensando..." enquanto a IA responde e, depois de 3 segundos, o botão "Parar".
// - avisoDaIA: o aviso de uma linha quando a IA falhou, com "Tentar de novo" quando dá para tentar depois.
//
// Uso típico numa tela (só por toque da pessoa, nunca ao abrir a tela):
//   const r = await ia.entenderPedido(texto, nomes, { ...pensandoEm(caixa) });
// Tudo aqui devolve texto como texto (html`` escapa); nada vira HTML.

import * as ia from '../servicos/ia.js';
import { html, etiqueta, nota, botao } from '../ui.js';

export const TEXTO_PRIVACIDADE = 'O que você manda (a frase, a fala ou a foto) vai para o Claude, na sua conta.';
/** No modo servidor (a IA é a do servidor do app): sem marca e sem "na sua conta" de outro serviço. */
export const TEXTO_PRIVACIDADE_NO_SERVIDOR = 'O que você manda (a frase, a fala ou a foto) vai para o servidor do app para a IA ler.';
export const TEXTO_LIDO = 'lido pela IA, confira';
export const TEXTO_PENSANDO = 'Pensando...';
export const TEXTO_PARAR = 'Parar';
export const TEXTO_DAS_REGRAS = 'Lido pelas regras do app.';
export const TEXTO_TENTAR = 'Tentar de novo';
export const ROTULO_LIGADA = 'IA ligada';
export const ROTULO_DESLIGADA = 'IA desligada';
/** Tempo até o botão "Parar" aparecer. */
export const ESPERA_PARA_PARAR_MS = 3000;

const ESTILO = new URL('../../css/ia.css', import.meta.url).href;

/**
 * Garante o css/ia.css na página (uma vez). Enquanto o index.html não tiver o link, esta função põe.
 * Chamada pelas peças abaixo; a tela não precisa chamar.
 */
export function garantirEstilo() {
  if (typeof document === 'undefined' || !document.head) return;
  const ja = [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === ESTILO);
  if (ja) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ESTILO;
  link.setAttribute('data-ia-estilo', '');
  document.head.append(link);
}

/**
 * O selo "IA ligada" / "IA desligada" com a linha do motivo embaixo.
 * @param {{ligada: boolean, motivo?: string}|null} [estado] o que ia.estado() devolveu; sem estado: desligada
 * @returns {import('../ui.js').Trecho}
 */
export function seloDaIA(estado) {
  garantirEstilo();
  const ligada = Boolean(estado && estado.ligada);
  const motivo = estado && typeof estado.motivo === 'string' && estado.motivo ? estado.motivo : ia.TEXTOS_DA_IA.foraDoClaude;
  return html`<div class="ia-selo" data-ia-selo="${ligada ? 'ligada' : 'desligada'}">${etiqueta(ligada ? ROTULO_LIGADA : ROTULO_DESLIGADA, ligada ? 'ok' : 'neutro')}<p class="mudo pequeno ia-selo-motivo" data-ia-motivo>${motivo}</p></div>`;
}

/**
 * O selo com o estado de agora (consulta ia.estado(); não pergunta nada ao Claude nem à pessoa).
 * @returns {Promise<import('../ui.js').Trecho>}
 */
export async function seloDaIAAgora() {
  let estado = null;
  try {
    estado = await ia.estado();
  } catch {
    estado = null;
  }
  return seloDaIA(estado);
}

/**
 * A linha de privacidade, para pôr perto de todo botão que manda algo para a IA.
 * Mostre só quando a IA está ligada (fora do Claude nada vai para a IA).
 */
export function linhaDePrivacidade() {
  garantirEstilo();
  // Com a IA do servidor (ia.estado() já consultado pela tela), a frase do servidor (conferência da etapa C).
  const agora = ia.estadoAgora();
  const texto = agora && agora.servidor ? TEXTO_PRIVACIDADE_NO_SERVIDOR : TEXTO_PRIVACIDADE;
  return html`<p class="mudo pequeno ia-privacidade" data-ia-privacidade>${texto}</p>`;
}

/** A marca "lido pela IA, confira", ao lado de cada campo ou linha que a IA leu, até a pessoa confirmar. */
export function marcaLidoPelaIA() {
  garantirEstilo();
  return html`<span class="ia-lido" data-lido-pela-ia>${etiqueta(TEXTO_LIDO, 'alerta')}</span>`;
}

/**
 * A linha curta de quando a leitura foi feita pelas regras do app (sem IA ou depois de uma falha).
 * @param {string} [aviso] o aviso da IA, posto antes ("A IA não respondeu agora. Tente de novo depois.")
 */
export function linhaDasRegras(aviso = '') {
  garantirEstilo();
  const texto = aviso ? `${aviso} ${TEXTO_DAS_REGRAS}` : TEXTO_DAS_REGRAS;
  return html`<p class="mudo pequeno ia-regras" data-ia-regras>${texto}</p>`;
}

/**
 * O aviso de uma linha quando a IA falhou. Nada quando a pessoa parou (cancelado) ou não há aviso.
 * Com tentarDepois e acaoTentar: o botão "Tentar de novo" (data-acao = acaoTentar), que a tela liga com ui.ligar.
 * @param {{aviso?: string, cancelado?: boolean, tentarDepois?: boolean}} resposta o que a função da IA devolveu
 * @param {{acaoTentar?: string}} [o]
 */
export function avisoDaIA(resposta, o = {}) {
  if (!resposta || resposta.cancelado || !resposta.aviso) return html``;
  garantirEstilo();
  const tentar = resposta.tentarDepois && o.acaoTentar
    ? botao({ rotulo: TEXTO_TENTAR, acao: o.acaoTentar, tipo: 'secundario' })
    : '';
  return html`<div class="ia-aviso" data-ia-aviso>${nota({ tipo: 'alerta', texto: resposta.aviso })}${tentar}</div>`;
}

function acharLugar(lugar) {
  if (typeof document === 'undefined') return null;
  if (typeof lugar === 'string') return document.querySelector(lugar);
  if (typeof lugar === 'function') return lugar();
  return lugar && typeof lugar.append === 'function' ? lugar : null;
}

/**
 * Põe o "Pensando..." dentro de lugar e, depois de 3 segundos, o botão "Parar" (que chama parar()).
 * @param {Element|string|(() => Element)} lugar elemento, seletor ou função que acha o elemento
 * @param {{parar?: () => void, texto?: string, esperaParaParar?: number}} [o]
 * @returns {{fechar: () => void}}
 */
export function pensando(lugar, o = {}) {
  const alvo = acharLugar(lugar);
  if (!alvo) return { fechar() {} };
  garantirEstilo();
  const caixa = document.createElement('div');
  caixa.className = 'ia-pensando';
  caixa.setAttribute('data-ia-pensando', '');
  caixa.setAttribute('role', 'status');
  caixa.setAttribute('aria-live', 'polite');
  const ponto = document.createElement('span');
  ponto.className = 'ia-pensando-ponto';
  ponto.setAttribute('aria-hidden', 'true');
  const texto = document.createElement('span');
  texto.className = 'ia-pensando-texto';
  texto.textContent = o.texto || TEXTO_PENSANDO;
  caixa.append(ponto, texto);
  alvo.append(caixa);

  let relogio = null;
  if (typeof o.parar === 'function') {
    const espera = Number.isFinite(o.esperaParaParar) ? Math.max(0, o.esperaParaParar) : ESPERA_PARA_PARAR_MS;
    relogio = setTimeout(() => {
      relogio = null;
      if (!caixa.isConnected) return;
      const parar = document.createElement('button');
      parar.type = 'button';
      parar.className = 'botao botao-secundario ia-parar';
      parar.setAttribute('data-ia-parar', '');
      parar.textContent = TEXTO_PARAR;
      parar.addEventListener('click', () => {
        parar.disabled = true;
        o.parar();
      }, { once: true });
      caixa.append(parar);
    }, espera);
  }
  return {
    fechar() {
      if (relogio) clearTimeout(relogio);
      relogio = null;
      caixa.remove();
    },
  };
}

/**
 * Os ganchos { aoComecar, aoTerminar } que as funções de js/servicos/ia.js aceitam, já ligados ao "Pensando..."
 * dentro de lugar. Ex.: await ia.entenderFrase(frase, modelos, { ...pensandoEm(caixa) }).
 * @param {Element|string|(() => Element)} lugar
 * @param {{texto?: string, esperaParaParar?: number}} [o]
 * @returns {{aoComecar: (p: {parar: () => void}) => void, aoTerminar: () => void}}
 */
export function pensandoEm(lugar, o = {}) {
  let aberto = null;
  return {
    aoComecar({ parar } = {}) {
      if (aberto) aberto.fechar();
      aberto = pensando(lugar, { ...o, parar });
    },
    aoTerminar() {
      if (aberto) aberto.fechar();
      aberto = null;
    },
  };
}
