// Uma festinha curta quando uma etapa da obra fica concluída (pedido do dono, 12/12/2026: a pessoa gosta de voltar; sem
// pressa falsa, sem gente de mentira). Qualquer tela que conclui uma etapa (a foto de conclusão, a medição de 100%, o
// cronograma) grava o documento da etapa; aqui o app ouve a coleção `etapas` e compara com o que já sabia dela.
// - Só o que mudou NESTA aba (origem 'local'): o que chega de outra aba ou da sincronização não festeja.
// - Só a etapa que o app já tinha visto antes sem estar concluída (as etapas de uma obra são lidas quando a obra abre):
//   a obra de exemplo, o backup importado e a carga do pacote não festejam.
// - Um papel picado leve e uma linha ("Laje batida!" na laje; "Etapa concluída: <nome>" nas outras) por 3 segundos,
//   sem botão e sem prender a tela. Fora das telas da obra, a linha diz também o nome da obra. Com "reduzir movimento" no aparelho, só a linha (css/inicio.css, "festa").

import * as dados from './dados.js';
import { html, icone } from './ui.js';

const conhecidas = new Map(); // id da etapa → situação vista por último
const obrasLidas = new Set();
const MAXIMO_NUMA_MUDANCA = 5; // mais que isso numa vez é carga (backup, pacote), não uma etapa concluída na obra
const PAPEIS = 14;
let parar = null;

/** Lê as etapas da obra aberta (uma vez por obra nesta visita), para saber depois o que mudou. */
export async function lembrarEtapasDaObra(obraId) {
  if (!obraId || obrasLidas.has(obraId)) return;
  obrasLidas.add(obraId);
  try {
    for (const e of await dados.listar('etapas', { obra: obraId })) {
      if (e && typeof e.id === 'string' && !conhecidas.has(e.id)) conhecidas.set(e.id, e.situacao);
    }
  } catch {
    obrasLidas.delete(obraId);
  }
}

/**
 * A frase da festa: a laje ganha a dela; as outras, o nome da etapa. Fora das telas da obra (revisão 3, achado 8), a
 * frase diz também de que obra é ("Etapa concluída: Fundação · Casa da Rua 3 🎉").
 */
export function fraseDaFesta(etapa, nomeDaObra = '') {
  const nome = String((etapa && (etapa.nome || etapa.servico)) || '').trim();
  const obra = String(nomeDaObra || '').trim();
  const daObra = obra ? ` · ${obra}` : '';
  if (/\blaje\b/i.test(nome)) return `Laje batida!${daObra} 🎉`;
  return nome ? `Etapa concluída: ${nome}${daObra} 🎉` : `Etapa concluída!${daObra} 🎉`;
}

/** A pessoa está numa tela desta obra? (lá a etapa está à vista; fora, a festa diz o nome da obra) */
function naTelaDaObra(obraId) {
  if (typeof location === 'undefined' || !obraId) return false;
  const rota = String(location.hash || '').replace(/^#/, '');
  return rota === `obra-${obraId}` || rota.startsWith(`obra-${obraId}-`);
}

/**
 * Um toque curto de vibração (10 ms), quando o aparelho tem e a pessoa não pediu "reduzir movimento". Nunca falha.
 */
export function tremer() {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    navigator.vibrate(10);
  } catch { /* sem vibração */ }
}

/** Mostra a festa (uma de cada vez). nomeDaObra: fora das telas da obra, o nome dela vai junto na frase. */
export function festejar(etapa, nomeDaObra = '') {
  if (typeof document === 'undefined') return;
  tremer();
  const velha = document.querySelector('[data-festa]');
  if (velha) velha.remove();
  const el = document.createElement('div');
  el.className = 'festa';
  el.dataset.festa = '';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = html`<div class="festa-papeis" aria-hidden="true">${Array.from({ length: PAPEIS }, () => html`<i class="festa-papel"></i>`)}</div>
    <p class="festa-linha">${icone('certo')}<span data-festa-texto>${fraseDaFesta(etapa, nomeDaObra)}</span></p>`.toString();
  document.body.append(el);
  setTimeout(() => el.remove(), 3200);
}

/** Liga a escuta (uma vez, na abertura do app). */
export function vigiarEtapas() {
  if (parar) return;
  parar = dados.aoMudar(['etapas'], async ({ mudancas, origem }) => {
    const daqui = (mudancas || []).filter((m) => m && m.colecao === 'etapas' && typeof m.id === 'string');
    if (!daqui.length) return;
    const concluidas = [];
    for (const m of daqui) {
      const antes = conhecidas.get(m.id);
      const doc = await dados.ler('etapas', m.id).catch(() => null);
      if (!doc) continue;
      conhecidas.set(m.id, doc.removido ? undefined : doc.situacao);
      if (origem === 'local' && !doc.removido && !doc.simulado && doc.situacao === 'concluida' && antes !== undefined && antes !== 'concluida') concluidas.push(doc);
    }
    if (!concluidas.length || daqui.length > MAXIMO_NUMA_MUDANCA) return;
    const etapa = concluidas[0];
    let nomeDaObra = '';
    if (!naTelaDaObra(etapa.obra)) {
      const obra = await dados.ler('obras', etapa.obra).catch(() => null);
      nomeDaObra = (obra && obra.nome) || 'obra';
    }
    festejar(etapa, nomeDaObra);
  });
}
