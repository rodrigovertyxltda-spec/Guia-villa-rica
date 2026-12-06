// Arquivos escolhidos na barra de baixo (foto da câmera ou anexo) esperando a tela de destino: a nota em "Comprei", a
// foto da obra nas fotos de andamento, o projeto em Revisões e o documento em Documentação.
// Ficam só na memória desta aba, por obra: nada é gravado antes de a pessoa confirmar na tela de destino.

import { html, nota } from '../../ui.js';

/** Tipos de arquivo que a barra entrega a outra tela. */
export const TIPOS_PENDENTES = Object.freeze(['nota', 'foto-da-obra', 'projeto', 'documento']);

const pendentes = new Map(); // `${tipo}:${obraId}` → { arquivo, nome, lida }

const chave = (tipo, obraId) => `${tipo}:${obraId}`;

/**
 * Guarda o arquivo para a tela de destino (troca o que já estava esperando do mesmo tipo na mesma obra).
 * @param {'nota'|'foto-da-obra'|'projeto'|'documento'} tipo
 * @param {string} obraId
 * @param {Blob} arquivo
 */
export function guardarPendente(tipo, obraId, arquivo) {
  if (!TIPOS_PENDENTES.includes(tipo) || !obraId || !(arquivo instanceof Blob)) return;
  pendentes.set(chave(tipo, obraId), { arquivo, nome: String(arquivo.name || 'arquivo').slice(0, 120), lida: null });
}

/** O arquivo que espera esta tela ({arquivo, nome, lida}), sem tirar. null quando não há. */
export function verPendente(tipo, obraId) {
  return pendentes.get(chave(tipo, obraId)) || null;
}

/** Tira e devolve o arquivo que espera esta tela (a tela vai usar agora). */
export function pegarPendente(tipo, obraId) {
  const p = verPendente(tipo, obraId);
  pendentes.delete(chave(tipo, obraId));
  return p;
}

/** Esquece o arquivo que esperava esta tela. */
export function esquecerPendente(tipo, obraId) {
  pendentes.delete(chave(tipo, obraId));
}

/** Leva o que esperava numa obra para outra (a pessoa trocou a obra na tela de destino). */
export function moverPendentes(deObra, paraObra) {
  for (const tipo of TIPOS_PENDENTES) {
    const p = pendentes.get(chave(tipo, deObra));
    if (!p) continue;
    pendentes.delete(chave(tipo, deObra));
    pendentes.set(chave(tipo, paraObra), p);
  }
}

/** Guarda o que a IA leu do arquivo (a nota), para a tela mostrar com "lido pela IA, confira". */
export function anotarLeitura(tipo, obraId, lida) {
  const p = verPendente(tipo, obraId);
  if (p) p.lida = lida && typeof lida === 'object' ? lida : null;
}

/**
 * O aviso no alto da tela de destino: qual arquivo veio da barra e o que fazer com ele.
 * @param {{nome: string}} p o pendente
 * @param {string} texto o que fazer ("Toque em Anexar no passo certo.")
 */
export function avisoDoPendente(p, texto) {
  return html`<div data-arquivo-da-barra>${nota({ tipo: 'info', titulo: `Arquivo da barra: ${p.nome}`, texto })}</div>`;
}
