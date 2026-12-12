// Peças comuns das telas da equipe: leitura dos dados da equipe de uma obra, nomes de tela das formas de
// combinado, quem está agindo, a porta antes de gravar e o registro no histórico. Nada aqui desenha a tela inteira.
// As contas (folha, presença, vales, medição) são todas de js/nucleo/folha.js e js/nucleo/medicoes.js.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import { html, vazio, botao, etiqueta, aviso, dinheiro, numero, selo } from '../../ui.js';
import { vale, porId } from '../../nucleo/modelo.js';
import { folhaDeHoje, pessoaRemovida, ultimoDiaDeFechamento, diaJaPago as diaPagoNaFolha } from '../../nucleo/folha.js';
import { medicoesParaConfirmar } from '../../nucleo/medicoes.js';
import { NOMES_DOS_DIAS, formatarDiaCurto, ehDia } from '../../nucleo/datas.js';

/** Nome de tela de cada forma de combinado. */
export const NOME_DA_FORMA = Object.freeze({ diaria: 'Diária', empreitada: 'Empreitada', m2: 'Por m²', fixo: 'Fixo' });
/** Como a forma aparece no "ver como" e na lista curta ("diarista", "empreiteiro"…). */
export const NOME_DO_PERIODO = Object.freeze({ semanal: 'por semana', quinzenal: 'por quinzena', mensal: 'por mês' });
/** Texto da fração de presença. */
export const NOME_DA_FRACAO = Object.freeze({ 1: 'dia inteiro', 0.5: 'meio dia' });
/** Limite de tamanho de arquivo anexado (comprovante do banco, nota de serviço). */
export const LIMITE_DE_ARQUIVO = 20 * 1024 * 1024;

const COLECOES = Object.freeze(['equipe', 'combinados', 'presencas', 'vales', 'medicoes', 'pagamentos', 'membros', 'etapas', 'locais', 'pontos']);

/** Coleções que as telas da equipe observam para redesenhar sozinhas. */
export const OBSERVADAS = Object.freeze(['equipe', 'combinados', 'presencas', 'vales', 'medicoes', 'pagamentos', 'membros', 'pontos']);

/** Rota da área dentro da obra: rota(ctx, 'equipe', 'pessoa', id) → 'obra-<obra>-equipe-pessoa-<id>'. */
export function rota(ctx, ...partes) {
  return ['obra', ctx.obraId, ...partes].join('-');
}

/** Rota da remessa da equipe de uma obra (a tela da equipe e o fechamento de sexta abrem por aqui). */
export function rotaDaRemessa(obraId) {
  return `obra-${obraId}-remessa`;
}

/** Rota da tela da equipe de uma obra. */
export function rotaDaEquipe(obraId) {
  return `obra-${obraId}-equipe`;
}

/**
 * Tudo o que as telas da equipe leem de uma obra, de uma vez. A equipe vem COM os removidos (a pessoa removida
 * com valor em aberto continua na folha); `ativos` traz só quem está na obra.
 */
export async function lerEquipe(obraId) {
  const opcoes = { obra: obraId };
  const [[equipe, combinados, presencas, vales, medicoes, pagamentos, membros, etapas, locais, pontos], todasAsPresencas] = await Promise.all([
    Promise.all(COLECOES.map((c) => dados.listar(c, c === 'equipe' ? { ...opcoes, removidos: true } : opcoes))),
    dados.listar('presencas', { ...opcoes, removidos: true }),
  ]);
  const ordenados = [...equipe].sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR') || a.id.localeCompare(b.id));
  return {
    equipe: ordenados,
    ativos: ordenados.filter((p) => !pessoaRemovida(p)),
    combinados,
    presencas,
    // "Não veio" marcado de propósito (a presença tirada): a tela mostra o botão aceso; nada marcado fica apagado.
    naoVieram: todasAsPresencas.filter((p) => p && p.removido === true),
    vales,
    medicoes,
    pagamentos,
    membros: membros.filter((m) => vale(m) && m.situacao !== 'removido'),
    etapas,
    locais,
    // O ponto ("Cheguei" e "Saí" com a localização conferida): só o resultado, nunca a coordenada (js/nucleo/ponto.js).
    pontos,
  };
}

/** Folha de hoje (até o dia de fechamento mais recente), com o período de cada pessoa. */
export function folhaDaObra(base, obra, hoje = tempo.diaLocal()) {
  return folhaDeHoje({ ...base, obra }, hoje);
}

/** Dia de fechamento mais recente pelo calendário (o fim do período da folha de hoje). */
export function fimDoPeriodo(obra, hoje = tempo.diaLocal()) {
  return ultimoDiaDeFechamento(hoje, obra && Number.isInteger(obra.diaFechamento) ? obra.diaFechamento : undefined);
}

/** A pessoa da equipe que corresponde a quem está agindo (o executor que marca o próprio "cheguei"), ou null. */
export function euNaEquipe(ctx, base) {
  const id = ctx.atuante && ctx.atuante.membro ? ctx.atuante.membro.equipe : null;
  if (!id) return null;
  return (base.equipe || []).find((p) => p.id === id) || null;
}

/** Quem está agindo: id do membro (ou da conta, para o titular sem cadastro em membros) e nome. */
export function quemAge(ctx) {
  const a = ctx.atuante || {};
  return { id: (a.membro && a.membro.id) || (ctx.conta && ctx.conta.id) || null, nome: a.nome || (ctx.conta && ctx.conta.nome) || '' };
}

/** Quem gere a equipe por inteiro (vê a folha): titular e consultor. */
export function veFolha(ctx) {
  return ctx.pode('verFolha');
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
 * Registro do histórico ("quem fez o quê e quando"), para gravar junto, na mesma transação.
 * Em "ver como", a camada de dados marca simulado: true sozinha.
 */
export function registroDoHistorico(ctx, acao, alvo = '') {
  const quem = quemAge(ctx);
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

/** Lê um documento da obra; null se não existe ou é de outra obra (removido também vem). */
export async function lerDaObra(colecao, id, obraId) {
  if (!dados.idValido(id)) return null;
  const doc = await dados.ler(colecao, id);
  return doc && doc.obra === obraId ? doc : null;
}

/** Nome de etapa para a tela: "Sala · Reboco". */
export function nomeDaEtapa(etapa, locais) {
  if (!etapa) return 'etapa';
  const local = etapa.local ? (locais instanceof Map ? locais.get(etapa.local) : porId(locais).get(etapa.local)) : null;
  return [local && local.nome, etapa.nome].filter(Boolean).join(' · ') || 'etapa';
}

/** Dia da semana por extenso ("sexta"). */
export function nomeDoDia(numeroDoDia) {
  return NOMES_DOS_DIAS[numeroDoDia] || '';
}

function textoDoDiaDePagamento(c) {
  const marcado = c.diaPagamento === null || c.diaPagamento === undefined || c.diaPagamento === '' ? null : Number(c.diaPagamento);
  if (c.periodicidade === 'mensal') return `paga no dia ${Number.isInteger(marcado) && marcado >= 1 ? marcado : 1}`;
  if (c.periodicidade === 'quinzenal') {
    const primeiro = Number.isInteger(marcado) && marcado >= 1 ? ((marcado - 1) % 15) + 1 : 1;
    return `paga nos dias ${primeiro} e ${primeiro + 15}`;
  }
  return Number.isInteger(marcado) && marcado >= 0 && marcado <= 6 ? `paga ${marcado === 0 || marcado === 6 ? 'no' : 'na'} ${nomeDoDia(marcado)}` : 'paga no dia do fechamento';
}

/**
 * Texto de um combinado. Com `comValor`, leva os valores em reais (só para quem vê a folha).
 * @param {object} c combinado
 * @param {{comValor: boolean, etapas?: object[], locais?: object[]}} o
 */
export function textoDoCombinado(c, o) {
  const partes = [];
  // Valor zero é "falta o valor": o construtor cadastra a forma e o titular escreve o valor depois.
  const valor = typeof c.valor === 'number' && Number.isFinite(c.valor) && c.valor > 0 ? c.valor : null;
  const semValor = o.comValor && valor === null ? 'falta o valor' : null;
  const etapas = (c.etapas || []).length;
  if (c.forma === 'diaria') {
    partes.push('Diária');
    if (o.comValor) partes.push(semValor || `${dinheiro(valor)} por dia`);
  } else if (c.forma === 'empreitada') {
    partes.push('Empreitada');
    if (o.comValor) partes.push(semValor || dinheiro(valor));
    partes.push(`${etapas} ${etapas === 1 ? 'etapa' : 'etapas'}`);
  } else if (c.forma === 'm2') {
    partes.push('Por m²');
    if (o.comValor) partes.push(semValor || `${dinheiro(valor)} o m²`);
    if (Number(c.areaTotal) > 0) partes.push(`${numero(Number(c.areaTotal))} m²`);
    partes.push(`${etapas} ${etapas === 1 ? 'etapa' : 'etapas'}`);
  } else if (c.forma === 'fixo') {
    partes.push(`Fixo ${NOME_DO_PERIODO[c.periodicidade] || NOME_DO_PERIODO.semanal}`);
    if (o.comValor) partes.push(semValor || dinheiro(valor));
    partes.push(textoDoDiaDePagamento(c));
  } else {
    partes.push('Combinado');
  }
  return partes.join(' · ');
}

/** Combinados ativos de uma pessoa. */
export function combinadosDe(pessoaId, combinados) {
  return (combinados || []).filter((c) => vale(c) && c.ativo !== false && c.pessoa === pessoaId);
}

/** Texto curto das formas de uma pessoa, sem valor ("Diária", "Empreitada e Fixo por semana"). */
export function formasDe(pessoa, combinados) {
  if (pessoa.registrado === true) return 'carteira assinada';
  const lista = combinadosDe(pessoa.id, combinados).map((c) => (c.forma === 'fixo' ? `Fixo ${NOME_DO_PERIODO[c.periodicidade] || NOME_DO_PERIODO.semanal}` : NOME_DA_FORMA[c.forma] || 'Combinado'));
  if (!lista.length) return 'sem combinado';
  return lista.length === 1 ? lista[0] : `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
}

/**
 * O dia já foi pago para esta pessoa? Então não se mexe mais na presença. Pago é o dia que entrou numa diária
 * paga (ou o período de um pagamento pago sem diária); o dia de fechamento pago às 16h continua aberto para o
 * "cheguei" das 22h, que entra no pagamento seguinte.
 */
export function diaJaPago(pessoaId, dia, pagamentos) {
  return ehDia(dia) && diaPagoNaFolha(pagamentos, pessoaId, dia);
}

/**
 * Medições que esperam confirmação e mexem na folha: a mais nova de cada etapa, ainda não confirmada, de etapa coberta
 * por algum combinado ativo por empreitada ou por m².
 */
export function medicoesQueMexemNaFolha(base) {
  const cobertas = new Set();
  for (const c of base.combinados || []) {
    if (!vale(c) || c.ativo === false || (c.forma !== 'empreitada' && c.forma !== 'm2')) continue;
    const dono = (base.equipe || []).find((p) => p.id === c.pessoa);
    if (!dono) continue;
    for (const e of c.etapas || []) cobertas.add(e);
  }
  return medicoesParaConfirmar(base.medicoes).filter((m) => cobertas.has(m.etapa));
}

/** Combinados ativos sem valor (o construtor cadastrou a forma; o titular ainda não pôs o valor). */
export function combinadosSemValor(base) {
  const ativos = new Set((base.ativos || []).map((p) => p.id));
  return (base.combinados || []).filter((c) => vale(c) && c.ativo !== false && ativos.has(c.pessoa)
    && !(typeof c.valor === 'number' && Number.isFinite(c.valor) && c.valor > 0));
}

/** Selo "simulado neste aparelho" quando o documento (ou um dos campos pedidos) foi gravado em "ver como". */
export function seloSimulado(doc, campos) {
  if (!doc) return '';
  const marcados = Array.isArray(doc.camposSimulados) ? doc.camposSimulados : null;
  if (doc.simulado !== true) return '';
  if (campos && marcados && !campos.some((c) => marcados.includes(c))) return '';
  return selo('simulado');
}

/** Etiqueta da situação de recibo de um pagamento pago. */
export function etiquetaDoRecibo(pagamento) {
  if (!pagamento || pagamento.situacao !== 'pago') return etiqueta('a pagar', 'alerta');
  return pagamento.recebimentoConfirmado === true ? etiqueta('com recibo', 'ok') : etiqueta('sem recibo', 'alerta');
}

/** "de 06/03 a 12/03" ou "até 12/03" (pessoa que nunca tinha sido paga). */
export function textoDoPeriodo(periodo) {
  if (!periodo) return '';
  if (ehDia(periodo.de)) return `de ${formatarDiaCurto(periodo.de)} a ${formatarDiaCurto(periodo.ate)}`;
  return `até ${formatarDiaCurto(periodo.ate)}`;
}

/** Tela de "não achei" (rota com id que não existe, ou de outra obra). */
export function naoAchado(ctx, titulo) {
  return vazio({
    icone: 'turma',
    titulo,
    texto: 'Pode ter sido apagado deste aparelho.',
    acoes: botao({ rotulo: 'Voltar para a equipe', href: `#${rotaDaEquipe(ctx.obraId)}`, tipo: 'secundario' }),
  });
}

/** Tela de "esta parte não é da sua função". */
export function semAcesso(ctx, texto) {
  return vazio({
    icone: 'turma',
    titulo: 'Esta parte não é da sua função',
    texto,
    acoes: botao({ rotulo: 'Voltar para a equipe', href: `#${rotaDaEquipe(ctx.obraId)}`, tipo: 'secundario' }),
  });
}

/** Nome do arquivo anexado: só a data e o tipo (dado de pessoa nunca entra em nome de arquivo). */
export function nomeDeAnexo(prefixo, arquivo) {
  const tipo = String(arquivo && arquivo.type || '');
  let ext = 'bin';
  if (/^image\//.test(tipo)) ext = 'jpg';
  else if (/pdf/.test(tipo)) ext = 'pdf';
  return `${prefixo}-${tempo.diaLocal()}.${ext}`;
}

/** Centavos inteiros para o texto de um campo de valor ("150,00"), só com conta de inteiros. Sem valor: ''. */
export function centavosParaCampo(centavos) {
  if (!Number.isSafeInteger(centavos) || centavos <= 0) return '';
  return `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, '0')}`;
}

/** Aviso de regra em frase de tela: primeira letra maiúscula e ponto final. */
export function frase(texto) {
  const t = String(texto || '').trim();
  if (!t) return '';
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}`;
}

/** Texto de quem não tem valor a mostrar. */
export const SEM_VALOR = html`<span class="mudo">—</span>`;
