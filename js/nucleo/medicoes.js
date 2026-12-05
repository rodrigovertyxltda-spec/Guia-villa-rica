// Medições: o percentual que vale para a folha é o da última medição confirmada pelo
// titular ou pelo consultor. O percentual do cronograma (etapas.percentual) anda com a foto.

import { vale } from './modelo.js';
import { arredondar, limitarPercentual } from './dinheiro.js';
import { TETO_SEM_CONCLUSAO } from './cronograma.js';

/** @typedef {import('./modelo.js').Medicao} Medicao */
/** @typedef {import('./modelo.js').Etapa} Etapa */
/** @typedef {import('./modelo.js').Foto} Foto */

function maisRecente(lista, campo) {
  let escolhida = null;
  for (const medicao of lista) {
    if (!escolhida || String(medicao[campo] ?? '') >= String(escolhida[campo] ?? '')) escolhida = medicao;
  }
  return escolhida;
}

/**
 * Última medição confirmada de uma etapa, ou null.
 * @param {string} etapaId
 * @param {Medicao[]} medicoes
 * @returns {Medicao|null}
 */
export function ultimaMedicaoConfirmada(etapaId, medicoes) {
  const confirmadas = (medicoes || []).filter((m) => vale(m) && m.etapa === etapaId && Boolean(m.confirmadaPor));
  return maisRecente(confirmadas, 'confirmadaEm');
}

/**
 * Percentual da etapa que vale para a folha: o da última medição confirmada. Sem nenhuma, zero.
 * @param {string} etapaId
 * @param {Medicao[]} medicoes
 * @returns {number}
 */
export function percentualConfirmadoDaEtapa(etapaId, medicoes) {
  const medicao = ultimaMedicaoConfirmada(etapaId, medicoes);
  return medicao ? limitarPercentual(medicao.percentual) : 0;
}

/**
 * Lista "medições para confirmar": de cada etapa, só a medição mais nova, se ela ainda
 * não foi confirmada.
 * @param {Medicao[]} medicoes
 * @returns {Medicao[]}
 */
export function medicoesParaConfirmar(medicoes) {
  const porEtapa = new Map();
  for (const medicao of (medicoes || []).filter(vale)) {
    const atual = porEtapa.get(medicao.etapa);
    if (!atual || String(medicao.criadoEm ?? '') >= String(atual.criadoEm ?? '')) porEtapa.set(medicao.etapa, medicao);
  }
  return [...porEtapa.values()].filter((m) => !m.confirmadaPor);
}

/**
 * Medição que nasce de uma foto de andamento ou de conclusão, ainda sem confirmação.
 * Foto de início ou de embutidos não gera medição (devolve null).
 * @param {Foto} foto
 * @param {{novoId: () => string, agora?: string}} opcoes
 * @returns {Medicao|null}
 */
export function medicaoDaFoto(foto, opcoes) {
  if (!foto || (foto.tipo !== 'andamento' && foto.tipo !== 'conclusao')) return null;
  const percentual = foto.tipo === 'conclusao'
    ? 100
    : Math.min(TETO_SEM_CONCLUSAO, arredondar(limitarPercentual(foto.percentualInformado ?? foto.percentualSugerido ?? 0)));
  return {
    id: opcoes.novoId(),
    obra: foto.obra,
    etapa: foto.etapa,
    percentual,
    foto: foto.id,
    confirmadaPor: null,
    confirmadaEm: null,
    criadoEm: opcoes.agora ?? foto.quando ?? null,
  };
}

/**
 * Confirma uma medição. Se quem confirma corrigir o percentual, o cronograma é corrigido junto.
 * Só medição de foto de conclusão (ou de etapa já concluída) pode ficar em 100.
 * @param {Medicao} medicao
 * @param {Etapa|null} etapa
 * @param {{por: string, agora: string, percentual?: number|null}} opcoes por: id de quem confirma
 * @returns {{medicao: Medicao, etapa: Etapa|null, corrigida: boolean}}
 */
export function confirmarMedicao(medicao, etapa, opcoes) {
  if (!opcoes || !opcoes.por) throw new Error('falta dizer quem confirma a medição');
  const informado = opcoes.percentual;
  const temCorrecao = informado !== null && informado !== undefined && informado !== ''
    && Number.isFinite(Number(informado)) && Number(informado) !== medicao.percentual;
  let percentual = limitarPercentual(medicao.percentual);
  if (temCorrecao) {
    const teto = medicao.percentual === 100 || etapa?.situacao === 'concluida' ? 100 : TETO_SEM_CONCLUSAO;
    percentual = Math.min(teto, arredondar(limitarPercentual(Number(informado))));
  }
  const corrigida = percentual !== medicao.percentual;
  const nova = { ...medicao, percentual, confirmadaPor: opcoes.por, confirmadaEm: opcoes.agora };
  let etapaNova = etapa ? { ...etapa } : null;
  if (etapaNova && corrigida) {
    etapaNova.percentual = percentual;
    etapaNova.situacao = percentual === 100 ? 'concluida' : 'em-andamento';
  }
  return { medicao: nova, etapa: etapaNova, corrigida };
}
