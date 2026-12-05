// Serviço Mensageria: mensagens que o app enviaria e receberia pelo WhatsApp automático.
// NESTA ENTREGA É SIMULAÇÃO: nada sai do aparelho. As mensagens ficam na coleção "mensagens"
// e aparecem na tela "Mensagens", com o botão "simular resposta".
// (O WhatsApp por link, aberto pelo toque da pessoa, é outra coisa: fica em js/whatsapp.js.)
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as tempo from '../tempo.js';

export const simulado = true;

/**
 * Registra uma mensagem de saída (o que o app enviaria).
 * @param {{obra: string, cotacao?: string|null, para: string, texto: string}} m para: nome de quem recebe
 * @returns {Promise<object>} o documento gravado em "mensagens"
 */
export async function enviar(m) {
  return dados.gravar('mensagens', {
    obra: m.obra,
    cotacao: m.cotacao || null,
    para: String(m.para ?? ''),
    canal: 'whatsapp',
    sentido: 'saida',
    texto: String(m.texto ?? ''),
    simulada: true,
    situacao: 'a-enviar',
    quando: tempo.agora(),
  });
}

/** Marca uma mensagem de saída como enviada (a pessoa abriu o WhatsApp por link, por exemplo). */
export async function marcarEnviada(id) {
  return dados.alterar('mensagens', id, { situacao: 'enviada' });
}

/**
 * Registra uma resposta simulada (o que o app receberia).
 * @param {{obra: string, cotacao?: string|null, de: string, texto: string, respondeA?: string}} m
 *   de: nome de quem respondeu; respondeA: id da mensagem de saída, que passa para "respondida".
 */
export async function simularResposta(m) {
  if (m.respondeA) await dados.alterar('mensagens', m.respondeA, { situacao: 'respondida' });
  return dados.gravar('mensagens', {
    obra: m.obra,
    cotacao: m.cotacao || null,
    para: String(m.de ?? ''),
    canal: 'whatsapp',
    sentido: 'entrada',
    texto: String(m.texto ?? ''),
    simulada: true,
    situacao: 'respondida',
    quando: tempo.agora(),
  });
}

/** Mensagens de uma obra, da mais nova para a mais antiga. Com `cotacao`, só as dela. */
export async function listar(obra, filtro = {}) {
  return dados.listar('mensagens', {
    obra,
    onde: filtro.cotacao ? { cotacao: filtro.cotacao } : undefined,
    ordem: '-quando',
  });
}
