// Pessoas da obra: o que as telas da área usam juntas (rotas, porta antes de gravar, histórico, leitura e selos).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import * as auth from '../../servicos/auth.js';
import { html, aviso, botao, etiqueta, selo, vazio } from '../../ui.js';
import { papeisQuePodeConvidar } from '../../nucleo/papeis.js';
import { participa, situacaoDe, soAPropriaEquipe } from './regras.js';

/** Coleções que fazem as telas da área redesenharem sozinhas. */
export const OBSERVADAS = Object.freeze(['membros', 'combinados', 'equipe', 'historico', 'contas']);

/** Rota da lista de pessoas da obra. */
export function rotaDasPessoas(obraId) {
  return `obra-${obraId}-pessoas`;
}

/** Rota da tela de uma pessoa da obra. */
export function rotaDaPessoa(obraId, membroId) {
  return `obra-${obraId}-pessoa-${membroId}`;
}

/** Rota do formulário do convite (com a pessoa da equipe, quando o convite sai do cadastro da equipe). */
export function rotaDoConvidar(obraId, equipeId = null) {
  return equipeId ? `obra-${obraId}-convidar-${equipeId}` : `obra-${obraId}-convidar`;
}

/** Rota do convite pronto para enviar (mensagem, link e WhatsApp). */
export function rotaDoConvite(obraId, membroId) {
  return `obra-${obraId}-convite-${membroId}`;
}

/** Quem está agindo: id do membro (ou da conta, para o titular sem cadastro em membros) e nome. */
export function quemAge(ctx) {
  const a = ctx.atuante || {};
  return { id: (a.membro && a.membro.id) || (ctx.conta && ctx.conta.id) || null, nome: a.nome || (ctx.conta && ctx.conta.nome) || '' };
}

/** Titular e consultor: veem a lista inteira, com celular, quem teve o acesso cortado e o histórico de cada um. */
export function gereAsPessoas(ctx) {
  return Boolean(ctx.atuante) && (ctx.papel === 'titular' || ctx.papel === 'consultor');
}

/** Quem age é o titular (o "ver como" de outra pessoa não é). */
export function ehTitular(ctx) {
  return Boolean(ctx.atuante && ctx.atuante.titular === true);
}

/** O titular de verdade, fora do "ver como": é quem pode ligar o "ver como" pela lista. */
export function titularDeVerdade(ctx) {
  return ehTitular(ctx) && !ctx.atuante.simulado && Boolean(ctx.atuante.eu) && ctx.atuante.eu.papel === 'titular';
}

/** Id do membro que está agindo (null para o titular sem cadastro em membros). */
export function meuMembroId(ctx) {
  return (ctx.atuante && ctx.atuante.membro && ctx.atuante.membro.id) || null;
}

/** Quem age pode mandar (ou mandar de novo) o convite desta pessoa? Pelo papel e, no construtor, só a própria equipe. */
export function podeConvidarEste(ctx, membro) {
  if (!membro || !participa(membro) || membro.papel === 'titular' || membro.conta) return false;
  if (!ctx.pode('convidar')) return false;
  if (!papeisQuePodeConvidar(ctx.papel).includes(membro.papel)) return false;
  return !soAPropriaEquipe(ctx.papel) || Boolean(membro.equipe);
}

/** Pode abrir a tela desta pessoa? Quem gere as pessoas, a própria pessoa e quem pode mandar o convite dela. */
export function podeVerPessoa(ctx, membro) {
  if (!membro) return false;
  if (gereAsPessoas(ctx)) return true;
  if (membro.id && membro.id === meuMembroId(ctx)) return true;
  return podeConvidarEste(ctx, membro);
}

/** Pode ver o celular desta pessoa? Quem gere as pessoas e quem mandou o convite. */
export function podeVerCelular(ctx, membro) {
  if (!membro) return false;
  if (gereAsPessoas(ctx)) return true;
  const eu = meuMembroId(ctx);
  return Boolean(eu) && (membro.id === eu || membro.convidadoPor === eu);
}

/**
 * A porta antes de gravar: confere de novo, na hora do toque, se a pessoa pode (papel, permissões, obra fechada).
 * Mostra o motivo quando não pode.
 */
export async function exigir(ctx, acao) {
  const d = await permissoes.podeFazer(acao, { obra: ctx.obraId });
  if (!d.ok) aviso(d.texto || 'Você não pode fazer isso nesta obra.', { tipo: 'erro' });
  return d.ok;
}

/**
 * Porta das ações que são só do titular: ajustar o que cada pessoa pode, mudar disciplinas e cortar o acesso.
 * Passa por podeFazer('convidar') (papel e obra fechada) e confere, na hora, que quem age é o titular.
 */
export async function exigirTitular(ctx) {
  if (!(await exigir(ctx, 'convidar'))) return false;
  const quem = await sessao.atuante(ctx.obraId);
  if (!quem || quem.titular !== true) {
    aviso('Só o titular ajusta o que cada pessoa pode e corta o acesso.', { tipo: 'erro' });
    return false;
  }
  return true;
}

/**
 * Quem age agora, lido de novo (depois de entrar com o número, a conta deste aparelho pode ter ganhado o id da conta
 * da nuvem: o `ctx` da tela ainda tem o de antes).
 */
export async function quemAgeAgora(ctx) {
  const a = await sessao.atuante(ctx.obraId);
  if (!a) return quemAge(ctx);
  return { id: (a.membro && a.membro.id) || sessao.contaAtivaId() || null, nome: a.nome || '' };
}

/**
 * Registro do histórico ("quem fez o quê e quando"), para gravar junto, na mesma transação.
 * Em "ver como", a camada de dados marca simulado: true sozinha.
 * @param {object} [quem] quem age (padrão: quemAge(ctx); depois de entrar com o número, quemAgeAgora(ctx))
 */
export function registroDoHistorico(ctx, acao, alvo = '', quem = quemAge(ctx)) {
  return {
    colecao: 'historico',
    doc: {
      obra: ctx.obraId,
      quem: quem.id,
      quemNome: quem.nome,
      papel: ctx.papel || null,
      acao: String(acao),
      alvo: String(alvo || ''),
      quando: tempo.agora(),
    },
  };
}

/** Lê uma pessoa da obra: null se não existe, é de outra obra ou foi apagada (removido: true). */
export async function lerMembro(obraId, membroId) {
  if (!dados.idValido(membroId)) return null;
  const membro = await dados.ler('membros', membroId);
  return membro && membro.obra === obraId && membro.removido !== true ? membro : null;
}

/** Pessoas da obra, inclusive quem teve o acesso cortado (situacao 'removido'). Sem os apagados. */
export async function lerMembros(obraId) {
  return dados.listar('membros', { obra: obraId });
}

/** Etiqueta da situação: convidado, ativo ou removido. */
export function etiquetaDaSituacao(membro) {
  const s = situacaoDe(membro);
  if (s === 'convidado') return etiqueta('convidado', 'alerta');
  if (s === 'removido') return etiqueta('removido', 'perigo');
  return etiqueta('ativo', 'ok');
}

/** Selos do que foi simulado: feito em "ver como", profissional da rede de exemplo e resposta simulada. */
export function selosDeSimulacao(membro) {
  if (!membro) return [];
  return [
    membro.simulado === true ? selo('simulado') : '',
    membro.rede ? selo('exemplo', 'profissional de exemplo') : '',
    membro.respostaSimulada === true ? selo('simulacao', 'resposta simulada') : '',
  ].filter(Boolean);
}

/** Tela de "não encontrado", com a volta para a lista de pessoas. */
export function naoAchado(ctx, titulo = 'Pessoa não encontrada') {
  return vazio({
    icone: 'convite',
    titulo,
    texto: 'Pode ter sido apagada deste aparelho.',
    acoes: botao({ rotulo: 'Ver as pessoas da obra', href: `#${rotaDasPessoas(ctx.obraId)}`, tipo: 'secundario' }),
  });
}

/** Tela de "esta parte não é da sua função". */
export function semAcesso(ctx, texto) {
  return vazio({
    icone: 'convite',
    titulo: 'Esta parte não é da sua função',
    texto,
    acoes: botao({ rotulo: 'Ver as pessoas da obra', href: `#${rotaDasPessoas(ctx.obraId)}`, tipo: 'secundario' }),
  });
}

/** Nome para as frases ("João Exemplo"); "pessoa sem nome" quando falta. */
export function nomeDe(membro) {
  return String((membro && membro.nome) || '').trim() || 'pessoa sem nome';
}

/** Trecho pronto: "Nome" em destaque, sempre como texto. */
export function nomeForte(membro) {
  return html`<strong>${nomeDe(membro)}</strong>`;
}

// ───────────────────────── modo servidor: convite e gente da obra pela nuvem ─────────────────────────

/**
 * MODO SERVIDOR: confere que a conta da nuvem está neste aparelho; sem ela, abre a folha de entrar com o motivo de
 * convidar (js/telas/entrar.js). Fora do modo servidor, não faz nada.
 * @returns {Promise<boolean>} true quando dá para falar com a nuvem
 */
export async function garantirContaDaNuvem() {
  if (!auth.modoServidor()) return false;
  if (auth.entrouNoServidor()) return true;
  try {
    const entrar = await import('../entrar.js');
    await entrar.pedirParaEntrar('convidar');
  } catch (erro) {
    console.error('Não deu para abrir a folha de entrar:', erro);
  }
  return auth.entrouNoServidor();
}

/**
 * MODO SERVIDOR: cria o convite na nuvem (o servidor confere o número: o link só abre a obra para quem entrar com ele).
 * Sem a conta da nuvem, pede para entrar antes. A obra que ainda está na fila da nuvem (acabou de entrar) sobe antes.
 * @param {string} obraId
 * @param {{celular: string, papel: string, disciplinas?: string[]}} o
 * @returns {Promise<{ok: true, convite: string, papel: string, link: string} | {ok: false, motivo: string, texto: string}>}
 */
export async function convidarPelaNuvem(obraId, o) {
  if (!(await garantirContaDaNuvem())) return { ok: false, motivo: 'sem-conta', texto: auth.textoDoConviteNaNuvem('sem-conta') };
  try {
    const sync = await import('../../servicos/sync.js');
    if (!sync.obraNaNuvem(obraId)) await sync.sincronizar();
  } catch (erro) {
    console.warn('A obra não subiu agora:', erro && erro.message ? erro.message : erro);
  }
  const r = await auth.criarConviteNoServidor(obraId, { telefone: o.celular, papel: o.papel, disciplinas: Array.isArray(o.disciplinas) ? o.disciplinas : [] });
  return r.ok ? r : { ...r, texto: auth.textoDoConviteNaNuvem(r.motivo) };
}

/**
 * Esta pessoa (ou o convite dela) está na nuvem? Então cortar o acesso, cancelar o convite e mudar o que ela pode
 * passam primeiro pelo servidor. Convite da nuvem que ainda espera resposta: `conviteNaNuvem` sem conta.
 * @param {object} membro
 * @returns {boolean}
 */
export function pessoaDaNuvem(membro) {
  if (!membro || !auth.modoServidor()) return false;
  return membro.doServidor === true || membro.conviteNaNuvem === true || auth.membroPelaNuvem(membro);
}
