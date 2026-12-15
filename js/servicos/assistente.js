// Assistente de dúvidas (pedido do dono, 06/12/2026): a pergunta que a pessoa escreve ou fala sobre um assunto do app
// vai para a IA, que EXPLICA e não sugere. As contas, os tamanhos e os preços vêm das regras e dos bancos do app.
//
// Regras deste módulo:
// - Vai só a dúvida (filtrada por filtrarDuvida de js/nucleo/assistente-pedido.js: sem CPF, CNPJ, telefone, e-mail,
//   Pix, valor de pagamento, senha, endereço, nome de pessoa da obra e o nome de quem se apresenta ou de quem a pessoa
//   fala, em maiúscula ou minúscula), a CHAVE do assunto e o mínimo do contexto (contextoParaIA de js/nucleo/ajuda.js:
//   tipo de obra e a medida que a pessoa está preenchendo). Nunca nome, endereço ou valor pago.
// - O pedido é ESTRUTURADO (pedidoDaDuvida: assunto, pergunta, anteriores, contexto, destinos, só ids e a pergunta) e
//   o texto para a IA é montado dele (textoDoPedido), com as mesmas funções puras que o servidor usa (docs do servidor,
//   §2.8: "o app manda só a pergunta e ids; o servidor monta o contexto").
// - A resposta é dado de fora: passa por js/nucleo/assistente-validar.js antes de aparecer (tira preço, número de
//   custo, recomendação de marca, loja ou profissional, ordem para o app, link e marcação; diz o que tirou; resposta
//   vazia volta para a do app). O "Ir para lá" da IA só vale com uma chave da lista FECHADA que foi mandada.
// - Uma pergunta por vez, só pelo toque da pessoa; nada aqui grava no banco. A conversa curta fica só na memória
//   desta visita (some ao fechar ou recarregar o app).
// - Quem pergunta é js/servicos/ia.js. Quando ia.js exportar perguntarDuvida(pedido, texto, opcoes) (pedido para a
//   junção: no Claude usa o texto; no modo servidor manda SÓ o pedido para POST /v1/ia/duvida), ele é usado sozinho.
//   Até lá vale o ADAPTADOR LOCAL abaixo (só dentro do Claude), com as regras de ia.js: estado(), uma por vez,
//   "Parar". A recusa que desliga ("você não deixou") desliga o assistente até recarregar e, quando ia.js exportar
//   desligarPorRecusa(codigo, motivo), o app inteiro também. SEM esse export, a recusa dada aqui só desliga o assistente.
//
// Ganchos do "Pensando...": o último parâmetro aceita { aoComecar({ parar }), aoTerminar(), sinal }, como em ia.js
// (js/telas/ia-selo.js, pensandoEm).

import { semChamadoDoSeuZe } from '../nucleo/intencao.js';
import * as ia from './ia.js';
import { TEXTOS_DA_IA, lerRecusa } from '../nucleo/ia-validar.js';
import * as ajuda from '../nucleo/ajuda.js';
import * as validar from '../nucleo/assistente-validar.js';
import {
  DUVIDA_MAXIMA, FUNCOES_MAXIMAS, PERGUNTAS_ANTERIORES, filtrarDuvida, funcoesParaIA, linhasDoContexto, textoParaDuvida,
  pedidoDaDuvida, textoDoPedido,
} from '../nucleo/assistente-pedido.js';

// As peças puras do pedido moram em js/nucleo/assistente-pedido.js (o servidor usa as mesmas); daqui saem iguais.
export {
  DUVIDA_MAXIMA, FUNCOES_MAXIMAS, PERGUNTAS_ANTERIORES, filtrarDuvida, funcoesParaIA, linhasDoContexto, textoParaDuvida,
  pedidoDaDuvida, textoDoPedido,
};
/** Trocas guardadas por assunto nesta visita. */
export const TROCAS_POR_ASSUNTO = 6;

const TAMANHO_MAXIMO_DO_PEDIDO = 200 * 1024; // como em ia.js: a plataforma aceita até 256 KiB

/** Textos de tela do assistente que vêm deste serviço. */
export const TEXTOS_DO_ASSISTENTE = Object.freeze({
  // Conferência de 07/12/2026: frase simples, que não deixa dúvida de quem respondeu.
  semIA: 'A IA está desligada. Esta é a resposta do próprio app.',
  semInternet: 'Sem internet agora. Esta é a resposta do próprio app.',
  semDuvida: 'Escreva ou fale a sua dúvida primeiro.',
  semAssunto: 'Escolha o assunto da dúvida primeiro.',
  naoServiu: validar.TEXTOS_DO_ASSISTENTE.ficouADoApp,
  explicadoPelaIA: validar.TEXTOS_DO_ASSISTENTE.explicadoPelaIA,
});

// ───────────────────────── a conversa desta visita (só na memória) ─────────────────────────

const conversas = new Map(); // chave do assunto → [{ pergunta, resposta }]
const rascunhos = new Map(); // chave do assunto → o que está escrito no campo e ainda não foi mandado

/**
 * As trocas desta visita sobre o assunto (cópia), da mais antiga para a mais nova.
 * @param {string} chave
 * @returns {Array<{pergunta: string, resposta: object}>}
 */
export function conversaDe(chave) {
  return (conversas.get(String(chave)) || []).map((t) => ({ ...t, resposta: { ...t.resposta } }));
}

/** Guarda uma troca (pergunta e o que apareceu) só na memória; fica no máximo TROCAS_POR_ASSUNTO por assunto. */
export function lembrarTroca(chave, pergunta, resposta) {
  const k = String(chave);
  const lista = conversas.get(k) || [];
  lista.push({ pergunta: String(pergunta ?? '').slice(0, DUVIDA_MAXIMA), resposta: { ...resposta } });
  while (lista.length > TROCAS_POR_ASSUNTO) lista.shift();
  conversas.set(k, lista);
}

/** O que a pessoa escreveu no campo do assunto e ainda não mandou (para voltar preenchido). */
export function rascunhoDe(chave) {
  return rascunhos.get(String(chave)) || '';
}

export function guardarRascunho(chave, texto) {
  const t = String(texto ?? '').slice(0, DUVIDA_MAXIMA);
  if (t.trim()) rascunhos.set(String(chave), t);
  else rascunhos.delete(String(chave));
}

/** Esquece a conversa e os rascunhos desta visita (troca de conta, "Apagar os dados"). */
export function esquecerConversa() {
  conversas.clear();
  rascunhos.clear();
}

// ───────────────────────── apoio ─────────────────────────

function semRede() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

const objeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function falha(aviso, codigo, extra = {}) {
  return { ok: false, aviso, codigo, cancelado: false, desligada: false, tentarDepois: false, ...extra };
}

// ───────────────────────── adaptador local (a junção troca por ia.perguntarDuvida) ─────────────────────────

/**
 * O adaptador local: faz UMA pergunta ao Claude com o texto pronto e devolve o JSON lido (ainda não conferido) ou a
 * falha traduzida, no mesmo formato da função interna perguntar() de js/servicos/ia.js. Só dentro do Claude; vale
 * enquanto ia.js não exporta perguntarDuvida. A recusa que desliga fica guardada aqui (o assistente não pergunta de
 * novo até recarregar) e vai para ia.js por desligarPorRecusa(codigo, motivo) quando esse export existir.
 * @param {{fonte: object, claude: () => unknown}} o fonte: o módulo ia.js (ou um falso nos testes); claude: quem
 *   devolve o window.claude
 */
function criarAdaptador({ fonte, claude }) {
  let amostra = null; // a capacidade "sample" do Claude, pedida uma vez
  let ocupada = false;
  let desligada = null; // { codigo, motivo }: recusa que desliga até recarregar (como em ia.js)

  async function pegarAmostra() {
    if (amostra) return amostra;
    const c = claude();
    if (!c || typeof c.use !== 'function') return null;
    try {
      const s = await c.use('sample');
      amostra = typeof s === 'function' && typeof s.json === 'function' ? s : null;
    } catch {
      amostra = null;
    }
    return amostra;
  }

  /** A recusa que desliga vai para ia.js (o app inteiro desliga, sem perguntar de novo), quando ia.js deixa. */
  function levarRecusa(codigo, motivo) {
    if (typeof fonte.desligarPorRecusa !== 'function') return;
    try {
      fonte.desligarPorRecusa(codigo, motivo);
    } catch { /* o assistente continua desligado do mesmo jeito */ }
  }

  /**
   * @param {string} texto
   * @param {{modelTier: 'quick'|'default', opcoes?: object}} o
   */
  async function perguntarTexto(texto, { modelTier, opcoes = {} }) {
    if (desligada) return falha(desligada.motivo, 'desligada', { desligada: true });
    const e = await fonte.estado();
    if (!e.ligada) return falha(e.motivo, 'desligada', { desligada: true });
    if (ocupada) return falha(TEXTOS_DA_IA.ocupada, 'ocupada', { tentarDepois: true });
    if (new TextEncoder().encode(texto).length > TAMANHO_MAXIMO_DO_PEDIDO) return falha(TEXTOS_DA_IA.grandeDemais, 'grande-demais');
    const externo = opcoes.sinal && typeof opcoes.sinal.addEventListener === 'function' ? opcoes.sinal : null;
    if (externo && externo.aborted) return falha('', 'cancelled', { cancelado: true });
    const s = await pegarAmostra();
    if (!s) return falha(TEXTOS_DA_IA.semCapacidade, 'desligada', { desligada: true });

    ocupada = true;
    const controle = new AbortController();
    const parar = () => controle.abort();
    if (externo) externo.addEventListener('abort', parar, { once: true });
    try {
      try {
        if (typeof opcoes.aoComecar === 'function') opcoes.aoComecar({ parar });
      } catch { /* o "Pensando..." é da tela */ }
      const parado = new Promise((resolver) => {
        if (controle.signal.aborted) resolver(parar);
        else controle.signal.addEventListener('abort', () => resolver(parar), { once: true });
      });
      const resposta = Promise.resolve().then(() => s.json(texto, { modelTier, signal: controle.signal, ...(opcoes.deNovo === true ? { cache: false } : {}) }));
      resposta.catch(() => {}); // depois do "Parar" a recusa 'cancelled' chega sozinha: não é erro
      const lido = await Promise.race([resposta, parado]);
      if (lido === parar) return falha('', 'cancelled', { cancelado: true });
      return { ok: true, valor: lido };
    } catch (erro) {
      const r = lerRecusa(erro);
      if (r.desliga) {
        desligada = { codigo: r.codigo, motivo: r.motivo };
        levarRecusa(r.codigo, r.motivo);
      }
      return falha(r.aviso, r.codigo, { cancelado: r.cancelado, desligada: r.desliga, tentarDepois: r.tentarDepois });
    } finally {
      ocupada = false;
      if (externo) externo.removeEventListener('abort', parar);
      try {
        if (typeof opcoes.aoTerminar === 'function') opcoes.aoTerminar();
      } catch { /* o "Pensando..." é da tela */ }
    }
  }

  return { perguntar: perguntarTexto, desligada: () => (desligada ? { ...desligada } : null) };
}

// ───────────────────────── o serviço ─────────────────────────

function assuntoDe(assunto, banco) {
  if (objeto(assunto)) return assunto;
  if (typeof assunto === 'string' && banco) {
    try {
      return ajuda.ajudaDe(assunto, banco);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * O serviço sobre uma fonte de IA: o módulo js/servicos/ia.js no app; um falso nos testes de unidade (estado,
 * perguntarDuvida?, desligarPorRecusa?). Exportado só para os testes.
 * @param {{fonte: object, claude?: () => unknown}} o
 */
export function _criarServico({ fonte, claude = () => (typeof window !== 'undefined' ? window.claude : undefined) }) {
  const adaptador = criarAdaptador({ fonte, claude });

  /**
   * A IA pode responder agora? (fonte.estado(): dentro do Claude ou, depois da junção, pelo servidor.) Não pergunta
   * nada à pessoa nem à IA. semInternet: o aparelho diz que está sem internet (fica a resposta do próprio app).
   * @returns {Promise<{ligada: boolean, motivo: string, semInternet: boolean}>}
   */
  async function disponivel() {
    let e = null;
    try {
      e = await fonte.estado();
    } catch {
      e = null;
    }
    const recusa = adaptador.desligada();
    const ligada = Boolean(e && e.ligada) && !recusa;
    const motivo = recusa ? recusa.motivo : (e && typeof e.motivo === 'string' && e.motivo) || TEXTOS_DA_IA.foraDoClaude;
    return { ligada, motivo, semInternet: semRede() };
  }

  /**
   * Quem faz a pergunta: ia.perguntarDuvida(pedido, texto, opcoes) quando existir (no Claude usa o texto; no modo
   * servidor manda só o pedido estruturado); senão, o adaptador local com o texto.
   */
  async function mandar(pedido, texto, opcoes) {
    if (typeof fonte.perguntarDuvida === 'function') {
      try {
        const r = await fonte.perguntarDuvida(pedido, texto, opcoes);
        return objeto(r) && typeof r.ok === 'boolean' ? r : falha(TEXTOS_DA_IA.defeito, 'resposta-invalida');
      } catch {
        return falha(TEXTOS_DA_IA.defeito, 'defeito');
      }
    }
    return adaptador.perguntar(texto, { modelTier: 'quick', opcoes });
  }

  /**
   * Pergunta à IA a dúvida da pessoa sobre um assunto e devolve a resposta JÁ CONFERIDA.
   * @param {object|string} assunto o assunto de ajudaDe(chave, banco) (ou a chave, com contexto.banco)
   * @param {string} pergunta o que a pessoa escreveu ou falou
   * @param {{banco?: object, valores?: object, modelos?: Array<{tipo: string, nome: string}>, pessoas?: string[],
   *   funcoes?: Array<{chave: string, nome: string}>}} [contexto]
   *   banco: dados/ajuda.json (prepararBanco); valores: o que a pessoa está preenchendo (vai só o que contextoParaIA
   *   deixa); modelos: os tipos de obra (o nome do tipo); pessoas: nomes que nunca vão; funcoes: a lista FECHADA do
   *   "Ir para lá" (o que a pessoa abre agora)
   * @param {{aoComecar?: Function, aoTerminar?: Function, sinal?: AbortSignal, deNovo?: boolean}} [opcoes]
   * @returns {Promise<{ok: true, texto: string, doApp: boolean, tirados: string[], aviso: string, irPara: string|null}
   *   | {ok: false, aviso: string, codigo: string, cancelado: boolean, desligada: boolean, tentarDepois: boolean}>}
   *   doApp: a resposta da IA não passou na conferência e o texto é a resposta do app; tirados: os motivos do que a
   *   conferência tirou (MOTIVOS de js/nucleo/assistente-validar.js); aviso: a nota para a pessoa ('' sem nada tirado).
   */
  async function perguntar(assunto, pergunta, contexto = {}, opcoes = {}) {
    const c = objeto(contexto) ? contexto : {};
    const banco = objeto(c.banco) ? c.banco : undefined;
    const a = assuntoDe(assunto, banco);
    if (!a || typeof a.chave !== 'string') return falha(TEXTOS_DO_ASSISTENTE.semAssunto, 'sem-assunto');
    const original = String(pergunta ?? '').trim().slice(0, DUVIDA_MAXIMA);
    const pessoas = Array.isArray(c.pessoas) ? c.pessoas.filter((p) => typeof p === 'string') : [];
    // "Seu Zé, como meço?": o chamado sai antes do filtro de nomes (senão vira "Seu [removido]").
    const mandada = filtrarDuvida(semChamadoDoSeuZe(original), pessoas, { banco });
    if (!mandada) return falha(TEXTOS_DO_ASSISTENTE.semDuvida, 'sem-texto');
    if (semRede()) return falha(TEXTOS_DO_ASSISTENTE.semInternet, 'sem-internet', { tentarDepois: true });

    const funcoes = funcoesParaIA(c.funcoes);
    const modelos = Array.isArray(c.modelos) ? c.modelos.filter((m) => objeto(m) && typeof m.tipo === 'string').map((m) => ({ tipo: m.tipo, nome: String(m.nome ?? '') })) : undefined;
    let minimo = null;
    try {
      minimo = ajuda.contextoParaIA(a, objeto(c.valores) ? c.valores : {}, modelos ? { modelos } : {});
    } catch {
      minimo = null;
    }
    const anteriores = conversaDe(a.chave).map((t) => filtrarDuvida(t.pergunta, pessoas, { banco })).filter(Boolean);
    const pedido = pedidoDaDuvida({ assunto: a.chave, pergunta: mandada, anteriores, contexto: minimo, funcoes });
    const texto = pedido ? textoDoPedido(pedido, { assunto: a, nomes: funcoes, modelos, pessoas, banco }) : '';
    if (!pedido || !texto) return falha(TEXTOS_DO_ASSISTENTE.semDuvida, 'sem-texto');
    const r = await mandar(pedido, texto, objeto(opcoes) ? opcoes : {});
    if (!r.ok) return r;
    return conferir(r.valor, a, { funcoes, banco, pergunta: mandada, contexto: minimo, pessoas, modelos });
  }

  return { disponivel, perguntar, adaptador };
}

const servico = _criarServico({ fonte: ia });

/** A IA pode responder agora? (veja _criarServico) */
export const disponivel = servico.disponivel;
/** Pergunta à IA a dúvida da pessoa e devolve a resposta JÁ CONFERIDA (veja _criarServico). */
export const perguntar = servico.perguntar;
/** O adaptador local, mesmo com o export de ia.js (só para os testes compararem os dois caminhos). */
export const _adaptadorLocal = servico.adaptador.perguntar;

/**
 * Confere o que a IA respondeu (validarResposta de js/nucleo/assistente-validar.js): tira o que não pode, diz o que
 * tirou, volta para a resposta do app quando não sobra nada, e só deixa o "Ir para lá" da lista fechada mandada.
 * Exportada para os testes.
 * @param {unknown} valor o JSON que a IA devolveu
 * @param {object} assunto o assunto (ajudaDe)
 * @param {{funcoes?: Array<{chave: string, nome: string}>, banco?: object, pergunta?: string, contexto?: object,
 *   pessoas?: string[], modelos?: Array<{nome: string}>}} [o]
 */
export function conferir(valor, assunto, o = {}) {
  const funcoes = funcoesParaIA(o.funcoes);
  const v = validar.validarResposta(valor, {
    ajuda: assunto,
    banco: o.banco,
    pergunta: typeof o.pergunta === 'string' ? o.pergunta : '',
    contexto: objeto(o.contexto) ? o.contexto : {},
    destinos: funcoes.map((f) => f.chave),
    pessoas: Array.isArray(o.pessoas) ? o.pessoas : [],
    modelos: Array.isArray(o.modelos) ? o.modelos : [],
  });
  return {
    ok: true,
    texto: v.texto,
    doApp: Boolean(v.deApp),
    tirados: (Array.isArray(v.tirados) ? v.tirados : []).map((t) => t.motivo),
    aviso: v.aviso || '',
    irPara: typeof v.irPara === 'string' ? v.irPara : null,
  };
}
