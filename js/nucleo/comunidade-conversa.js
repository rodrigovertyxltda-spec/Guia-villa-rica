// Comunidade: as regras da conversa de 1 com 1 (desenho, seções 3.11 e 5.6). Quem pode mandar, pedido de quem não é
// amigo, recusa silenciosa de 30 dias, apagar para os dois em 10 minutos e foto coberta de quem não é amigo.
// O filtro de texto da conversa é o de comunidade-filtro.js (`avisos(texto, { onde: 'conversa' })`).
// Puro: sem tela, sem banco, sem rede, sem relógio (quem chama manda `agora`). Roda no Node e no navegador.

import { ehObjeto, diasDesde, msDe } from './comunidade-comum.js';

/** Uma recusa (de amizade ou de conversa) vale 30 dias; o pedido sem resposta também some em 30 dias. */
export const DIAS_DA_RECUSA = 30;
export const DIAS_DO_PEDIDO = 30;
/** "Apagar para os dois" vale até 10 minutos depois de mandar. */
export const MINUTOS_PARA_APAGAR = 10;

const ehAmigo = (amizade) => amizade === true || amizade === 'amigos' || (ehObjeto(amizade) && amizade.situacao === 'amigos');

/** A recusa ainda vale (menos de 30 dias)? */
export function recusaValendo(recusa, agora) {
  const em = ehObjeto(recusa) ? recusa.em : recusa;
  const dias = diasDesde(em, agora);
  return dias !== null && dias >= 0 && dias < DIAS_DA_RECUSA;
}

/** O pedido de conversa passou de 30 dias sem resposta (some)? */
export function pedidoVencido(conversa, agora) {
  if (!ehObjeto(conversa) || conversa.situacao !== 'pedido') return false;
  const dias = diasDesde(conversa.criadoEm ?? conversa.ultimaEm, agora);
  return dias !== null && dias >= DIAS_DO_PEDIDO;
}

/**
 * Esta pessoa pode mandar mensagem agora? E, se pode, a mensagem chega (`entrega`) e em que situação fica a conversa.
 * "Quem pode me mandar mensagem" (a `privacidade` de quem recebe) vale para começar conversa: conversa nova ou pedido
 * que eu mesmo fiz. Conversa já aberta e resposta a um pedido que a outra pessoa me fez não dependem dessa escolha
 * (quem pediu quer conversar; "Aceitar abre a conversa" para os dois lados). Bloqueio vale sempre.
 * Recusa de menos de 30 dias: responde como se tivesse ido (`pode: true`), mas nada chega (`entrega: false`).
 * @param {object | null} conversa `{ situacao: 'pedido' | 'aberta' | 'recusada', pediu, criadoEm }` ou null (nova)
 * @param {string} de perfil de quem manda
 * @param {{ amizade?: boolean | string | object, privacidade?: 'todos' | 'amigos' | 'ninguem' | object,
 *   recusa?: object | null, agora: string, bloqueio?: boolean }} o
 * @returns {{ pode: boolean, motivo: null | 'nao-encontrado' | 'mensagens-fechadas' | 'pedido-pendente',
 *   situacao: null | 'pedido' | 'aberta', entrega: boolean }}
 */
export function podeMandar(conversa, de, { amizade = false, privacidade = 'todos', recusa = null, agora, bloqueio = false } = {}) {
  const nao = (motivo) => ({ pode: false, motivo, situacao: null, entrega: false });
  if (bloqueio === true) return nao('nao-encontrado');
  const c = ehObjeto(conversa) ? conversa : null;
  const amigos = ehAmigo(amizade);
  if (c && c.situacao === 'aberta') return { pode: true, motivo: null, situacao: 'aberta', entrega: true };
  const pedidoValendo = Boolean(c) && c.situacao === 'pedido' && !pedidoVencido(c, agora);
  // Responder ao pedido que a outra pessoa me fez aceita o pedido e abre a conversa.
  if (pedidoValendo && c.pediu !== de) return { pode: true, motivo: null, situacao: 'aberta', entrega: true };
  // Daqui para baixo é começar conversa (nova, ou o meu pedido ainda sem resposta): vale a escolha de quem recebe.
  const quem = ehObjeto(privacidade) ? privacidade.mensagens : privacidade;
  if (quem === 'ninguem') return nao('mensagens-fechadas');
  if (quem === 'amigos' && !amigos) return nao('mensagens-fechadas');
  if (amigos) return { pode: true, motivo: null, situacao: 'aberta', entrega: true };
  const recusou = recusaValendo(recusa, agora);
  // Quem pediu espera o aceite.
  if (pedidoValendo) return recusou ? { pode: true, motivo: null, situacao: 'pedido', entrega: false } : nao('pedido-pendente');
  if (recusou) return { pode: true, motivo: null, situacao: 'pedido', entrega: false };
  return { pode: true, motivo: null, situacao: 'pedido', entrega: true };
}

/**
 * A situação da conversa depois de uma mensagem que pôde ir (mensagem do sistema não muda nada).
 * @param {object | null} conversa
 * @param {{ de: string, tipo?: string }} mensagem
 * @param {{ amizade?: boolean | string | object }} [o]
 */
export function situacaoDepois(conversa, mensagem, { amizade = false } = {}) {
  const c = ehObjeto(conversa) ? conversa : null;
  if (ehObjeto(mensagem) && (mensagem.tipo === 'sistema' || mensagem.de === 'sistema')) return c ? c.situacao : null;
  if (!c) return ehAmigo(amizade) ? 'aberta' : 'pedido';
  if (c.situacao === 'aberta' || ehAmigo(amizade)) return 'aberta';
  if (c.situacao === 'pedido') return ehObjeto(mensagem) && mensagem.de !== c.pediu ? 'aberta' : 'pedido';
  return c.situacao;
}

/** Ainda dá para "Apagar para os dois"? Só quem mandou, até 10 minutos depois, e se ainda não foi apagada. */
export function podeApagarParaOsDois(mensagem, agora, quem = null) {
  if (!ehObjeto(mensagem) || mensagem.apagadaParaOsDois || mensagem.tipo === 'sistema') return false;
  if (quem !== null && mensagem.de !== quem) return false;
  const de = msDe(mensagem.criadoEm);
  const ate = msDe(agora);
  if (de === null || ate === null || ate < de) return false;
  return ate - de <= MINUTOS_PARA_APAGAR * 60000;
}

/** Foto de quem não é amigo chega coberta ("Foto de {apelido}." com "Ver"). */
export function fotoCoberta(mensagem, amizade) {
  return ehObjeto(mensagem) && mensagem.tipo === 'foto' && !ehAmigo(amizade);
}
