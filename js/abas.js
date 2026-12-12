// A barra de abas de baixo (pedido do parceiro, 12/12/2026: "como o Instagram"): Início, Obras, a do espaço (a
// Comunidade, só com a chave `comunidade` da instalação e quando o espaço aparece para a pessoa), Avisos e Ajustes.
// Fica nas telas principais fora da obra (a obra tem as abas dela); some nas telas de tela cheia (medir, câmera,
// editores), na tela de entrar, nas boas-vindas e no espaço da Comunidade (que tem a barra própria).
// Com a barra "Escreva ou fale o que precisa" na tela, as abas ficam embaixo dela (css/inicio.css, "barra de abas").

import { html, cru, icone } from './ui.js';
import { parteLigada } from './instalacao.js';

/** As telas que ganham as abas (as principais, fora da obra). */
const ROTAS_COM_ABAS = [/^inicio$/, /^grupo-[a-z]+$/, /^obras$/, /^obras-nova$/, /^obras-em-que-trabalho$/, /^avisos$/, /^config$/, /^perfil$/];

/** As abas fixas, na ordem; a do espaço entra entre Obras e Avisos. */
const ABAS = Object.freeze([
  { id: 'inicio', rotulo: 'Início', icone: 'inicio', href: '#inicio', ativa: /^(inicio|grupo-[a-z]+)$/ },
  { id: 'obras', rotulo: 'Obras', icone: 'guindaste', href: '#obras', ativa: /^obras(-nova|-em-que-trabalho)?$/ },
  { id: 'avisos', rotulo: 'Avisos', icone: 'sino', href: '#avisos', ativa: /^avisos$/ },
  { id: 'ajustes', rotulo: 'Ajustes', icone: 'chaveDeBoca', href: '#config', ativa: /^(config|perfil)$/, falado: 'Ajustes: Configurações' },
]);

/** A rota ganha as abas? (precisa de conta; nunca dentro da obra) */
export function rotaComAbas(rota, { conta = null, obraId = null } = {}) {
  if (!conta || obraId) return false;
  return ROTAS_COM_ABAS.some((r) => r.test(String(rota || '')));
}

/** A aba ativa da rota (ou null). */
export function abaDaRota(rota) {
  const a = ABAS.find((x) => x.ativa.test(String(rota || '')));
  return a ? a.id : null;
}

// Quantos avisos a tela inicial achou ("Para hoje"): o número pequeno na aba Avisos.
let quantosAvisos = 0;

function textoDosAvisos(n) {
  if (!n) return 'Avisos';
  return n === 1 ? 'Avisos: 1 coisa para fazer' : `Avisos: ${n} coisas para fazer`;
}

function htmlDaAba(a, ativa) {
  const atual = a.id === ativa ? cru(' aria-current="page"') : '';
  const n = a.id === 'avisos' ? quantosAvisos : 0;
  const falado = a.id === 'avisos' ? textoDosAvisos(n) : (a.falado || a.rotulo);
  return html`<a class="aba-app" href="${a.href}" data-aba="${a.id}" aria-label="${falado}"${atual}>${icone(a.icone)}<span class="aba-app-rotulo" aria-hidden="true">${a.rotulo}</span>${n ? html`<span class="aba-app-conta" data-abas-avisos aria-hidden="true">${n > 9 ? '9+' : String(n)}</span>` : ''}</a>`;
}

/** A aba do espaço: só com a chave da instalação; o módulo do espaço só carrega então. */
async function abaDoEspacoOuNada() {
  if (!parteLigada('comunidade')) return null;
  try {
    return (await import('./telas/comunidade/botao.js')).abaDoEspaco();
  } catch {
    return null;
  }
}

/**
 * Desenha (ou esconde) as abas no elemento #abas. Devolve true quando elas ficaram à vista.
 * @param {HTMLElement} el o #abas
 * @param {{rota: string, conta: object|null, obraId: string|null, esconder?: boolean}} o
 */
export async function desenharAbas(el, { rota, conta, obraId, esconder = false }) {
  if (!el) return false;
  if (esconder || !rotaComAbas(rota, { conta, obraId })) {
    el.hidden = true;
    el.replaceChildren();
    delete el.dataset.rota;
    return false;
  }
  const espaco = await abaDoEspacoOuNada();
  const ativa = abaDaRota(rota);
  const [inicio, obras, ...resto] = ABAS;
  el.innerHTML = html`<div class="abas-app-dentro">
    ${htmlDaAba(inicio, ativa)}${htmlDaAba(obras, ativa)}${espaco ? espaco.html : ''}${resto.map((a) => htmlDaAba(a, ativa))}
  </div>`.toString();
  el.dataset.rota = rota;
  el.hidden = false;
  if (!el.dataset.ligada) {
    el.dataset.ligada = 'sim';
    el.addEventListener('click', (evento) => {
      const alvo = evento.target instanceof Element ? evento.target.closest('[data-acao="abrir-espaco"]') : null;
      if (!alvo || !el.contains(alvo)) return;
      evento.preventDefault();
      import('./telas/comunidade/botao.js').then((m) => m.abrirOEspaco()).catch(() => {});
    });
  }
  return true;
}

/** Quantos avisos a tela inicial achou por último (o sino do cabeçalho da obra mostra o mesmo número). */
export function quantosAvisosAgora() {
  return quantosAvisos;
}

/** O número pequeno da aba Avisos (a tela inicial conta o "Para hoje" depois de desenhar). */
export function marcarAvisos(n) {
  quantosAvisos = Math.max(0, Math.round(Number(n) || 0));
  const aba = typeof document !== 'undefined' ? document.querySelector('#abas [data-aba="avisos"]') : null;
  if (!aba) return;
  aba.setAttribute('aria-label', textoDosAvisos(quantosAvisos));
  let conta = aba.querySelector('[data-abas-avisos]');
  if (!quantosAvisos) {
    if (conta) conta.remove();
    return;
  }
  if (!conta) {
    conta = document.createElement('span');
    conta.className = 'aba-app-conta';
    conta.dataset.abasAvisos = '';
    conta.setAttribute('aria-hidden', 'true');
    aba.append(conta);
  }
  conta.textContent = quantosAvisos > 9 ? '9+' : String(quantosAvisos);
}
