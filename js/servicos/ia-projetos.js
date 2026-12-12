// Leitura dos projetos de engenharia pela IA (foto ou print da folha, PDF escaneado fotografado): o mesmo contrato
// dos leitores sem IA (docs/projetos-ler.md). Só dentro do Claude (js/servicos/ia.js, lerFotoDoProjeto); a cobrança
// passa pela mesma porta da leitura da planta por IA (permissoes.lerComIA, ação 'leituraIA'): só gasta quando a IA
// respondeu. A resposta é conferida chave por chave (validarLeituraDoProjeto): só a lista fechada do app, origem
// "ia", confiança no máximo "media". Sem IA: ok false com o motivo em naoLido; a pessoa pode escrever à mão.

import { textoParaProjeto, validarLeituraDoProjeto, TIPOS_LIDOS } from '../nucleo/projeto-medicoes.js';

const NOMES = Object.freeze({ estrutural: 'estrutural', eletrico: 'elétrico', hidraulico: 'hidráulico', memorial: 'memorial' });

function semLeitura(tipo, motivo, extra = {}) {
  return { ok: false, tipo, medicoes: [], parametros: [], avisos: [], naoLido: motivo ? [motivo] : [], ...extra };
}

/**
 * Lê a imagem de um projeto com a IA.
 * @param {'estrutural'|'eletrico'|'hidraulico'|'memorial'} tipo
 * @param {Blob} arquivo a imagem (JPG, PNG, WEBP ou GIF)
 * @param {{obra?: string, opcoes?: object, lerComIA?: Function, ia?: {lerFotoDoProjeto: Function}}} [o]
 *   lerComIA e ia: para os testes (por padrão, js/permissoes.js e js/servicos/ia.js)
 * @returns {Promise<{ok: boolean, tipo: string, medicoes: object[], parametros: object[], avisos: string[],
 *   naoLido: string[], gasto?: object|null, cancelado?: boolean}>}
 */
export async function lerProjetoComIA(tipo, arquivo, o = {}) {
  if (!TIPOS_LIDOS.includes(tipo)) return semLeitura(tipo, 'O app não lê este tipo de projeto.');
  const ia = o.ia || (await import('./ia.js'));
  const lerComIA = o.lerComIA || (await import('../permissoes.js')).lerComIA;
  const ler = () => ia.lerFotoDoProjeto(textoParaProjeto(tipo), arquivo, (valor) => validarLeituraDoProjeto(tipo, valor), `projeto-${tipo}`, o.opcoes || {});
  const r = await lerComIA({ obra: o.obra, motivo: `Leitura do projeto ${NOMES[tipo]} (IA)` }, ler);
  if (!r || !r.ok) return semLeitura(tipo, (r && r.texto) || 'A leitura com IA não foi feita.', { cancelado: Boolean(r && r.motivo === 'cancelado') });
  const resposta = r.resposta;
  if (!resposta || !resposta.ok) return semLeitura(tipo, (resposta && resposta.aviso) || 'A IA não leu esta imagem.', { cancelado: Boolean(resposta && resposta.cancelado), gasto: null });
  const v = resposta.leitura;
  return { ok: true, tipo, medicoes: v.medicoes, parametros: v.parametros, avisos: v.avisos, naoLido: v.naoLido, gasto: r.gasto || null };
}
