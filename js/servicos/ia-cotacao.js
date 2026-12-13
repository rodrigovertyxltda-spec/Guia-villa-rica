// Leitura da foto da cotação do fornecedor pela IA (pedido do dono, 13/12/2026). O mesmo caminho da leitura da foto
// dos projetos (js/servicos/ia-projetos.js): só dentro do Claude (js/servicos/ia.js, lerFotoDoProjeto), cobrada pela
// mesma porta (permissoes.lerComIA, ação 'leituraIA'), que só gasta quando a IA respondeu. A resposta é conferida chave
// por chave (validarLeituraDaCotacao): só o nome do fornecedor, os itens e os preços; telefone, e-mail, CPF, CNPJ e
// endereço saem. Sem IA: ok false com o motivo; a foto fica guardada e a pessoa pode escrever as linhas.

import { textoParaCotacao, validarLeituraDaCotacao } from '../nucleo/cotacao-anexada.js';

/**
 * A IA lê fotos aqui? (Só a IA da página do Claude, como a leitura da planta.)
 * @param {{ia?: {estado: Function}}} [o] ia: para os testes
 */
export async function iaLeFotoDaCotacao(o = {}) {
  try {
    const ia = o.ia || (await import('./ia.js'));
    const e = await ia.estado();
    return Boolean(e && e.ligada && e.imagens && !e.servidor);
  } catch {
    return false;
  }
}

/**
 * Lê a foto de uma cotação com a IA.
 * @param {Blob} arquivo a foto (JPG, PNG, WEBP ou GIF)
 * @param {{obra?: string, opcoes?: object, lerComIA?: Function, ia?: {lerFotoDoProjeto: Function}}} [o]
 * @returns {Promise<{ok: boolean, fornecedor?: string, entregaDias?: number|null, linhas?: object[], aviso?: string, cancelado?: boolean}>}
 */
export async function lerCotacaoComIA(arquivo, o = {}) {
  const ia = o.ia || (await import('./ia.js'));
  const lerComIA = o.lerComIA || (await import('../permissoes.js')).lerComIA;
  const ler = () => ia.lerFotoDoProjeto(textoParaCotacao(), arquivo, validarLeituraDaCotacao, 'cotacao-anexada', o.opcoes || {});
  const r = await lerComIA({ obra: o.obra, motivo: 'Leitura da cotação do fornecedor (IA)' }, ler);
  if (!r || !r.ok) return { ok: false, aviso: (r && r.texto) || 'A leitura com IA não foi feita.', cancelado: Boolean(r && r.motivo === 'cancelado') };
  const resposta = r.resposta;
  if (!resposta || !resposta.ok) return { ok: false, aviso: (resposta && resposta.aviso) || 'A IA não leu esta foto.', cancelado: Boolean(resposta && resposta.cancelado) };
  const v = resposta.leitura;
  return { ok: true, fornecedor: v.fornecedor, entregaDias: v.entregaDias, linhas: v.linhas };
}
