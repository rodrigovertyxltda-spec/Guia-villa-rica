// Decisão de um gasto de Tijolos do app: pode ou não pode, quanto custa e por quê. Regra pura: sem tela, sem banco,
// sem rede, sem texto de tela. É a parte de permissoes.detalhe (js/permissoes.js) que não depende do aparelho: o app
// e o servidor de referência (servidor/modulos/tijolos.mjs) usam a MESMA função.
//
// Quem chama junta os números (saldo que dá para usar hoje, plano que vale hoje, uso do plano no ciclo, se a conta
// que paga já comprou) e o papel de quem tocou na obra; daqui sai a decisão. Os textos da tela continuam em
// js/permissoes.js (folhas de trava) e as mensagens do servidor em servidor/contexto.mjs.
//
// Convidado (quem toca não é o titular da obra): os Tijolos do app são do titular. A decisão marca `convidado: true`
// e quem responde não mostra a ele nada do saldo do titular (nem saldo, nem "faltam N", nem "limite").

import { ACOES, pode as podeNoPapel, valeNoArquivo } from './papeis.js';
import {
  ACOES_QUE_CUSTAM, soDepoisDaPrimeiraCompra, podeGastar, contaUsoNoPlano, pedeConfirmacao,
} from './tijolos.js';

/**
 * Ação de papel que gasta Tijolos do app → a linha da tabela que ela usa. "enviarCotacao" é a cotação enviada pelo
 * app; a cotação pelo WhatsApp de quem toca é a ação 'cotacaoWhatsApp' da tabela.
 */
export const GASTA = Object.freeze({ enviarCotacao: 'cotacao', fecharSemana: 'fecharSemana', gerarMaterialMes: 'materialMes' });

/** Ação da tabela de Tijolos do app → o que a pessoa precisa poder na obra para fazer. */
export const EXIGE = Object.freeze({
  cotacao: 'enviarCotacao', cotacaoWhatsApp: 'enviarCotacao', fecharSemana: 'fecharSemana', materialMes: 'gerarMaterialMes',
  // Marco 5: a planta completa ('projeto') e a planta 3D são de quem cuida da planta (titular e consultor).
  projeto: 'cuidarPlanta', planta3d: 'cuidarPlanta',
});

/**
 * Ações da tabela que, dentro de uma obra, só titular e consultor disparam (gastam bastante e não estão na matriz de
 * papéis). A estimativa entra aqui: refazer o orçamento da obra é de quem gere, não de quem executa (o executor gastava
 * os Tijolos do titular com estimativas de alvo inventado). Fora de obra, a estimativa é da própria conta.
 */
export const SO_QUEM_GERE = Object.freeze(['planta3d', 'video', 'videoFotos', 'projeto', 'estimativa']);

/**
 * Ações da tabela que valem também na obra fechada (arquivo): a leitura por IA da foto da nota (anexar nota vale no
 * arquivo).
 */
export const VALEM_NO_ARQUIVO = Object.freeze(['leituraIA']);

/** Os papéis que podem disparar as ações de SO_QUEM_GERE. */
const QUEM_GERE = Object.freeze(['titular', 'consultor']);

/**
 * O alvo de um gasto (a chave que faz a mesma coisa não ser paga duas vezes), no formato que o servidor aceita: letra
 * ou número no começo, depois letras, números e / _ : . - (sem ".."), até 200 ao todo. O app (js/permissoes.js, no
 * modo servidor) e o servidor (servidor/modulos/tijolos.mjs) usam este mesmo formato.
 */
export const FORMATO_DO_ALVO = /^[A-Za-z0-9][A-Za-z0-9/_:.-]{0,199}$/;

/**
 * Quantos Tijolos do app do titular cada convidado (quem não é o titular) pode gastar por dia, somando as obras dele.
 * Passou: o servidor recusa ('teto-do-convidado') e avisa o titular no extrato. Cabe uma cotação pelo app (30), um
 * fechamento da semana (5) e um pouco mais; o titular faz o que passar disso. A primeira ação do dia sempre cabe, mesmo
 * a que sozinha custa mais que o teto (o vídeo por IA do consultor): o teto segura a repetição, não a ação.
 */
export const TETO_DO_CONVIDADO_POR_DIA = 40;

/**
 * Este gasto do convidado passa do teto do dia?
 * @param {number} jaGastou o que ele já tirou hoje do titular (gastoDoConvidadoNoDia)
 * @param {number} custo o custo deste gasto
 * @param {number} [teto] TETO_DO_CONVIDADO_POR_DIA
 * @returns {boolean} true: recusar
 */
export function passaDoTetoDoConvidado(jaGastou, custo, teto = TETO_DO_CONVIDADO_POR_DIA) {
  return custo > 0 && jaGastou > 0 && jaGastou + custo > teto;
}

const DIA_NO_ALVO = /^\d{4}-\d{2}-\d{2}$/;
const MES_NO_ALVO = /^\d{4}-\d{2}(?:-simulado)?$/;
const ID_DE_COTACAO = /^cotacoes\/([A-Za-z0-9][A-Za-z0-9_.:-]*)$/;

/**
 * O alvo combina com a ação e com a obra? Vale para quem gasta como convidado: o alvo aponta para algo da obra, no
 * mesmo formato que as telas do app usam (texto livre não vale):
 * - cotacao e cotacaoWhatsApp: cotacoes/<id> (js/telas/compras/envio.js);
 * - fecharSemana: fechamentos/<obra>/<dia> (js/nucleo/fechamento.js, alvoDoFechamento);
 * - materialMes: fiscal/material-<obra>-<AAAA-MM> (js/nucleo/fiscal.js, idDoMaterialDoMes);
 * - as outras ações: qualquer alvo no formato.
 * @param {string} acao a linha da tabela
 * @param {string} alvo
 * @param {string|null} obraId
 * @returns {boolean}
 */
export function alvoCombina(acao, alvo, obraId) {
  if (typeof alvo !== 'string' || !FORMATO_DO_ALVO.test(alvo) || alvo.includes('..')) return false;
  const obra = String(obraId || '');
  if (acao === 'cotacao' || acao === 'cotacaoWhatsApp') return ID_DE_COTACAO.test(alvo);
  if (acao === 'fecharSemana') {
    const comeco = `fechamentos/${obra}/`;
    return Boolean(obra) && alvo.startsWith(comeco) && DIA_NO_ALVO.test(alvo.slice(comeco.length));
  }
  if (acao === 'materialMes') {
    const comeco = `fiscal/material-${obra}-`;
    return Boolean(obra) && alvo.startsWith(comeco) && MES_NO_ALVO.test(alvo.slice(comeco.length));
  }
  return true;
}

/**
 * O registro da obra que o alvo cita, para o servidor conferir que ele é desta obra: { colecao, id } ou null.
 * Só a cotação tem id próprio no alvo (cotacoes/<id>); no fechamento e no material do mês, a obra já está no alvo.
 * @param {string} alvo
 * @returns {{colecao: string, id: string}|null}
 */
export function registroDoAlvo(alvo) {
  const m = ID_DE_COTACAO.exec(String(alvo || ''));
  return m ? { colecao: 'cotacoes', id: m[1] } : null;
}

/**
 * Quanto o convidado já gastou hoje dos Tijolos do app do titular (pelos movimentos da conta do titular).
 * @param {Array<object>} movimentos os do titular
 * @param {string} quem a conta do convidado
 * @param {string} dia 'AAAA-MM-DD' (de hoje, no fuso de quem conta)
 * @param {(iso: string) => string} diaDe o dia de um instante, no mesmo fuso
 * @returns {number}
 */
export function gastoDoConvidadoNoDia(movimentos, quem, dia, diaDe) {
  let soma = 0;
  for (const m of movimentos || []) {
    if (!m || m.tipo !== 'gasto' || m.quem !== quem || !(m.quantidade < 0)) continue;
    if (diaDe(m.criadoEm) === dia) soma += -m.quantidade;
  }
  return soma;
}

/** Os motivos de recusa que decidirGasto pode dar. */
export const MOTIVOS_DO_GASTO = Object.freeze(['acao-desconhecida', 'sem-obra', 'sem-acesso', 'papel', 'obra-fechada', 'primeira-compra', 'tijolos']);

/**
 * Decide um gasto de Tijolos do app (ou uma ação de papel sem custo).
 * Ordem (a mesma de permissoes.detalhe):
 * 1. ação que não é de papel nem da tabela: 'acao-desconhecida';
 * 2. na obra: quem não participa ('sem-acesso'), papel ou permissão que não deixa ('papel'), ação só de quem gere
 *    para quem não gere ('papel'), obra fechada fora do que vale no arquivo ('obra-fechada');
 *    fora de obra: só a estimativa de uma obra nova ('sem-obra');
 * 3. ação da tabela: só depois da primeira compra ('primeira-compra'); saldo e limite do plano ('tijolos').
 * @param {{acao: string, obra?: {id: string, situacao?: string}|null, atuante?: {papel: string, permissoes?: string[],
 *   titular?: boolean}|null, saldo?: number, plano?: string, usoNoCiclo?: Record<string, number>, comprou?: boolean,
 *   tabela: object}} o
 *   obra: a obra do gasto (null fora de obra); atuante: o papel de quem tocou nessa obra (null fora de obra, ou se não
 *   participa); saldo: o que a conta que paga pode usar hoje (separarSaldo(...).usavel); plano: planoVigente de hoje da
 *   conta que paga; usoNoCiclo: usoNoCiclo(...) do ciclo de hoje; comprou: a conta que paga já comprou (ou tem plano)
 * @returns {{ok: boolean, motivo: null|'acao-desconhecida'|'sem-obra'|'sem-acesso'|'papel'|'obra-fechada'
 *   |'primeira-compra'|'tijolos', custo: number, falta: number, limite: boolean, acaoTijolos: string|null,
 *   acaoPapel: string|null, contaUso: boolean, convidado: boolean, confirmar: boolean}}
 *   acaoTijolos: a linha da tabela (null quando a ação não custa nada); contaUso: o plano conta o uso desta ação no
 *   ciclo (até o uso sem custo vai para o extrato); confirmar: perguntar antes de gastar (metade do saldo ou mais,
 *   passou do limite do plano, ou quem toca é convidado)
 */
export function decidirGasto(o) {
  const {
    acao, obra = null, atuante = null, saldo = 0, plano = 'nenhum', usoNoCiclo = {}, usoDaFranquia = {}, comprou = false, tabela,
  } = o || {};
  const ehDePapel = ACOES.includes(acao);
  const ehDeTijolos = ACOES_QUE_CUSTAM.includes(acao);
  const convidado = Boolean(atuante && atuante.titular !== true);
  const acaoPapel = ehDePapel ? acao : (Object.hasOwn(EXIGE, acao) ? EXIGE[acao] : null);
  const acaoTijolos = ehDeTijolos ? acao : (Object.hasOwn(GASTA, acao) ? GASTA[acao] : null);
  const resposta = (extra) => ({
    ok: false, motivo: null, custo: 0, falta: 0, limite: false, acaoTijolos, acaoPapel, contaUso: false, convidado, confirmar: false, franquia: false, franquiaAcabou: false, ...extra,
  });
  if (!ehDePapel && !ehDeTijolos) return resposta({ motivo: 'acao-desconhecida', acaoTijolos: null, acaoPapel: null });

  if (obra) {
    if (!atuante) return resposta({ motivo: 'sem-acesso' });
    const papel = atuante.papel;
    const permissoes = Array.isArray(atuante.permissoes) ? atuante.permissoes : [];
    if (acaoPapel && !podeNoPapel(papel, permissoes, acaoPapel)) return resposta({ motivo: 'papel' });
    if (SO_QUEM_GERE.includes(acao) && !QUEM_GERE.includes(papel)) return resposta({ motivo: 'papel' });
    // Obra fechada é arquivo, só para leitura: vale só o que está em ACOES_NO_ARQUIVO (js/nucleo/papeis.js) e
    // VALEM_NO_ARQUIVO.
    if (obra.situacao === 'fechada' && !VALEM_NO_ARQUIVO.includes(acao) && !valeNoArquivo(acaoPapel || acao)) return resposta({ motivo: 'obra-fechada' });
  } else if (acao !== 'estimativa') {
    // Fora de uma obra, só existe uma ação: gerar a estimativa de uma obra nova.
    return resposta({ motivo: 'sem-obra' });
  }

  if (!acaoTijolos) return resposta({ ok: true });
  // Cotação pelo app, vídeo por IA e planta arquitetônica: só depois da primeira compra (de Tijolos do app ou de plano).
  if (soDepoisDaPrimeiraCompra(acaoTijolos, tabela) && !comprou) return resposta({ motivo: 'primeira-compra' });
  const tem = Math.max(0, Math.round(Number(saldo) || 0));
  const gasto = podeGastar(tem, acaoTijolos, { plano, usoNoCiclo, usoDaFranquia }, tabela);
  // A franquia da tabela também conta o uso (até o que sai sem gastar vai para o extrato, marcado `franquia`).
  const contaUso = contaUsoNoPlano(acaoTijolos, plano, tabela) || gasto.franquia === true;
  if (!gasto.ok) {
    return resposta({
      motivo: 'tijolos', custo: gasto.custo, falta: gasto.falta, limite: gasto.limite, contaUso, franquiaAcabou: gasto.franquiaAcabou === true,
    });
  }
  const confirmar = gasto.custo > 0 && (gasto.limite || convidado || pedeConfirmacao(gasto.custo, tem));
  return resposta({
    ok: true, custo: gasto.custo, limite: gasto.limite, contaUso, confirmar, franquia: gasto.franquia === true, franquiaAcabou: gasto.franquiaAcabou === true,
  });
}
