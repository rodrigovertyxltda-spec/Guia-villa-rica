// Fechamento da semana: período, lista do que falta, cópia congelada da planilha e resumo.
// Tudo aqui é leitura dos dados da obra: nada muda número de orçamento, compra ou etapa.

import { vale, porId, itemAtivo, rotulo, SELO_PRECO_DE_EXEMPLO } from './modelo.js';
import { formatarReais, formatarQuantidade } from './dinheiro.js';
import {
  ehDia, somarDias, diaDaSemanaAnterior, diaDoInstante, noPeriodo, formatarDia, formatarDiaCurto,
  DIA_DE_FECHAMENTO_PADRAO,
} from './datas.js';
import { rotuloDaEtapa, etapasSemFotoNaSemana, etapasQueComecamNaSemanaSeguinte, FOTOS_DE_ANDAMENTO } from './cronograma.js';
import { medicoesParaConfirmar } from './medicoes.js';
import { calcularFolha, ultimoDiaDeFechamento, periodoDaPessoa } from './folha.js';
import { cotacoesSemResposta, HORAS_SEM_RESPOSTA } from './pedidos.js';
import { rotuloDaRevisao, impactoDaRevisao } from './revisoes.js';
import { custoReal, gastoDoPeriodo, itensCompradosAcimaDoPreco, planilha as montarPlanilha } from './orcamento.js';

/** @typedef {import('./modelo.js').Obra} Obra */
/** @typedef {import('./modelo.js').Fechamento} Fechamento */
/** @typedef {import('./modelo.js').Pendencia} Pendencia */
/** @typedef {import('./orcamento.js').ContextoDePreco} ContextoDePreco */

/** Hora padrão do aviso de fechamento. */
export const HORA_DE_FECHAMENTO_PADRAO = '16:00';

/** Tipos de pendência da lista de sexta, na ordem em que aparecem. */
export const TIPOS_DE_PENDENCIA = Object.freeze([
  'medicao', 'pagamento', 'compra-sem-nota', 'cotacao-sem-resposta', 'revisao', 'preco-acima',
  'etapa-sem-foto', 'material-a-comprar',
]);

/** Título de cada grupo da lista. */
export const TITULOS_DE_PENDENCIA = Object.freeze({
  medicao: 'Medições para confirmar',
  pagamento: 'Pagamentos da equipe',
  'compra-sem-nota': 'Compras sem nota',
  'cotacao-sem-resposta': 'Cotações sem resposta',
  revisao: 'Revisões para aprovar',
  'preco-acima': 'Itens comprados acima do preço de mercado',
  'etapa-sem-foto': 'Etapas em andamento sem foto na semana',
  'material-a-comprar': 'Material das etapas que começam na semana seguinte',
});

/**
 * Último fechamento gravado da obra (o de maior número de semana), ou null.
 * @param {Fechamento[]} fechamentos
 * @returns {Fechamento|null}
 */
export function ultimoFechamento(fechamentos) {
  let ultimo = null;
  for (const fechamento of fechamentos || []) {
    if (vale(fechamento) && (!ultimo || (Number(fechamento.semana) || 0) >= (Number(ultimo.semana) || 0))) ultimo = fechamento;
  }
  return ultimo;
}

/**
 * Número da próxima semana: 1, 2, 3…
 * @param {Fechamento[]} fechamentos
 * @returns {number}
 */
export function proximaSemana(fechamentos) {
  return (Number(ultimoFechamento(fechamentos)?.semana) || 0) + 1;
}

/**
 * Período que o fechamento de hoje cobre: do dia seguinte ao último fechamento até hoje.
 * No primeiro fechamento da obra, os sete dias que terminam hoje.
 * @param {Fechamento[]} fechamentos
 * @param {string} hoje dia em que a semana está sendo fechada
 * @returns {{de: string, ate: string, primeiro: boolean}}
 */
export function periodoDoFechamento(fechamentos, hoje) {
  if (!ehDia(hoje)) throw new Error('falta o dia do fechamento');
  const ultimo = ultimoFechamento(fechamentos);
  if (!ultimo || !ehDia(ultimo.ate)) return { de: somarDias(hoje, -6), ate: hoje, primeiro: true };
  const seguinte = somarDias(ultimo.ate, 1);
  return { de: seguinte > hoje ? hoje : seguinte, ate: hoje, primeiro: false };
}

/**
 * Dia de fechamento mais recente da obra pelo calendário: hoje, se hoje é o dia da semana que o titular
 * escolheu (padrão: sexta); senão o último que passou. Não olha a coleção `fechamentos`.
 * @param {Obra} obra
 * @param {string} hoje
 * @returns {string}
 */
export function diaDeFechamentoMaisRecente(obra, hoje) {
  return ultimoDiaDeFechamento(hoje, obra?.diaFechamento);
}

/**
 * Período da folha. É de cada pessoa e não depende de alguém ter tocado em "Fechar a semana":
 * vai do dia seguinte ao fim do último período PAGO da pessoa (aberto, null, se ela nunca foi paga)
 * até o dia de fechamento mais recente pelo calendário.
 * - Com a pessoa: devolve { de, ate } dela.
 * - Sem a pessoa: devolve só { ate }; calcularFolha() acha o começo de cada um.
 * @param {Obra} obra
 * @param {string} hoje
 * @param {object[]} [pagamentos]
 * @param {string} [pessoaId]
 * @returns {{de?: string|null, ate: string}}
 */
export function periodoDaFolha(obra, hoje, pagamentos, pessoaId) {
  const ate = diaDeFechamentoMaisRecente(obra, hoje);
  return pessoaId ? periodoDaPessoa(pessoaId, pagamentos, ate) : { ate };
}

/**
 * A obra já teve algum lançamento do dia a dia? Vale um pedido, uma compra, uma presença ou uma foto
 * (o que foi removido não conta).
 * @param {{pedidos?: object[], compras?: object[], presencas?: object[], fotos?: object[]}|null|undefined} lancamentos
 * @returns {boolean}
 */
export function temLancamento(lancamentos) {
  return listaDeLancamentos(lancamentos).length > 0;
}

const COLECOES_DE_LANCAMENTO = Object.freeze(['pedidos', 'compras', 'presencas', 'fotos']);

function listaDeLancamentos(lancamentos) {
  if (!lancamentos || typeof lancamentos !== 'object') return [];
  return COLECOES_DE_LANCAMENTO.flatMap((colecao) => (Array.isArray(lancamentos[colecao]) ? lancamentos[colecao] : []).filter(vale));
}

/**
 * Dia do primeiro lançamento da obra (quando foi registrado), ou null se não há lançamento ou se algum
 * não tem data que dê para ler.
 * @param {{pedidos?: object[], compras?: object[], presencas?: object[], fotos?: object[]}|null|undefined} lancamentos
 * @returns {string|null}
 */
export function diaDoPrimeiroLancamento(lancamentos) {
  let primeiro = null;
  for (const doc of listaDeLancamentos(lancamentos)) {
    const dia = diaDoInstante(doc.criadoEm) || diaDoInstante(doc.quando) || diaDoInstante(doc.dia) || diaDoInstante(doc.data);
    if (!dia) return null;
    if (primeiro === null || dia < primeiro) primeiro = dia;
  }
  return primeiro;
}

/**
 * Diz se o app deve mostrar o aviso de fechar a semana: no dia e na hora que o titular
 * escolheu (padrão: sexta, 16h) e em todo dia depois dele, até alguém fechar.
 * A obra do pacote de conteúdo (obra.pacote) só entra no aviso depois do primeiro lançamento (pedido, compra,
 * presença ou foto): obra que veio pronta e ainda não foi usada não cobra fechamento de ninguém, e as
 * semanas de antes do primeiro lançamento não ficam devendo.
 * @param {Obra} obra
 * @param {Fechamento[]} fechamentos
 * @param {{hoje: string, hora: string}} agora dia e hora ('HH:MM') do aparelho
 * @param {{pedidos?: object[], compras?: object[], presencas?: object[], fotos?: object[]}} [lancamentos]
 *   o que a obra já tem; só é olhado na obra do pacote (sem ele, a obra do pacote não avisa)
 * @returns {{avisar: boolean, diaMarcado: string, atrasado: boolean}}
 */
export function deveAvisarFechamento(obra, fechamentos, agora, lancamentos) {
  const diaFechamento = Number.isInteger(obra?.diaFechamento) ? obra.diaFechamento : DIA_DE_FECHAMENTO_PADRAO;
  const horaMarcada = /^\d{2}:\d{2}$/.test(obra?.horaFechamento ?? '') ? obra.horaFechamento : HORA_DE_FECHAMENTO_PADRAO;
  let diaMarcado = diaDaSemanaAnterior(agora.hoje, diaFechamento);
  if (diaMarcado === agora.hoje && String(agora.hora ?? '') < horaMarcada) diaMarcado = somarDias(diaMarcado, -7);
  const resposta = { avisar: false, diaMarcado, atrasado: agora.hoje > diaMarcado };
  if (obra?.situacao === 'fechada') return resposta;
  let criada = diaDoInstante(obra?.criadoEm);
  if (obra?.pacote === true) {
    if (!temLancamento(lancamentos)) return resposta;
    // Para a obra do pacote, a conta começa no primeiro lançamento, não no dia em que o pacote foi carregado.
    criada = diaDoPrimeiroLancamento(lancamentos) || criada;
  }
  if (criada && criada > diaMarcado) return resposta;
  const ultimo = ultimoFechamento(fechamentos);
  if (ultimo && ehDia(ultimo.ate) && ultimo.ate >= diaMarcado) return resposta;
  return { ...resposta, avisar: true };
}

function pendencia(tipo, texto, alvo, extra = {}) {
  return { tipo, texto, textoSimples: extra.textoSimples ?? texto, alvo, ...extra };
}

/** 1. Medições para confirmar. */
function pendenciasDeMedicao(dados, nomeDaEtapa) {
  return medicoesParaConfirmar(dados.medicoes).map((medicao) => pendencia(
    'medicao',
    `Confirmar medição: ${nomeDaEtapa(medicao.etapa)} em ${formatarQuantidade(Number(medicao.percentual) || 0)}%`,
    medicao.id,
  ));
}

/**
 * 2. Pagamentos da equipe: o que ficou a pagar de outras semanas e a folha de agora.
 * A folha de agora usa o período de cada pessoa (desde o último pagamento PAGO dela), até o dia de
 * fechamento mais recente: fechar a semana sem pagar não tira ninguém desta lista.
 */
function pendenciasDePagamento(dados, ateDaFolha) {
  const periodo = { ate: ateDaFolha };
  const equipe = porId(dados.equipe);
  const aPagar = (dados.pagamentos || []).filter((p) => vale(p) && p.situacao === 'a-pagar');
  const lista = aPagar.filter((p) => p.periodo?.ate !== periodo.ate).map((pagamento) => {
    const nome = equipe.get(pagamento.pessoa)?.nome ?? 'pessoa da equipe';
    return pendencia(
      'pagamento',
      `Pagar ${nome}: ${formatarReais(Number(pagamento.valor) || 0)} (de ${formatarDia(pagamento.periodo?.ate)})`,
      pagamento.id,
      { textoSimples: `Pagamento de ${nome} a fazer`, pessoa: pagamento.pessoa },
    );
  });
  if (!dados.equipe || dados.equipe.length === 0) return lista;
  for (const pessoa of calcularFolha(dados, periodo, { diaFechamento: dados.obra?.diaFechamento }).pessoas) {
    if (!pessoa.calculada || pessoa.bruto <= 0) continue;
    const rascunho = aPagar.find((p) => p.pessoa === pessoa.pessoa && p.periodo?.ate === periodo.ate);
    lista.push(pendencia('pagamento', `Pagar ${pessoa.nome}: ${formatarReais(pessoa.valor)}`, rascunho?.id ?? pessoa.pessoa, {
      textoSimples: `Pagamento de ${pessoa.nome} a fazer`, pessoa: pessoa.pessoa,
    }));
  }
  return lista;
}

/** 3. Compras sem nota (ficam na lista até ganharem nota). */
function pendenciasDeCompraSemNota(dados) {
  return (dados.compras || []).filter((c) => vale(c) && c.situacaoFiscal === 'sem-nota').map((compra) => {
    const quando = formatarDia(diaDoInstante(compra.data)) || 'sem data';
    return pendencia(
      'compra-sem-nota',
      `Compra sem nota: ${compra.lojaNome || 'loja não informada'}, ${quando}, ${formatarReais(Number(compra.valor) || 0)}`,
      compra.id,
      { textoSimples: `Compra de ${quando} sem nota` },
    );
  });
}

/** 4. Cotações enviadas e sem proposta há mais de 2 horas. */
function pendenciasDeCotacao(dados, agora) {
  return cotacoesSemResposta(dados.cotacoes, dados.propostas, agora).map((cotacao) => pendencia(
    'cotacao-sem-resposta',
    `Cotação nº ${cotacao.numero} sem resposta há mais de ${HORAS_SEM_RESPOSTA} horas`,
    cotacao.id,
  ));
}

/** 5. Revisões publicadas, esperando o titular aprovar ou recusar. */
function pendenciasDeRevisao(dados, contexto, comSelo) {
  return (dados.revisoes || []).filter((r) => vale(r) && r.situacao === 'publicada').map((revisao) => {
    const nome = `Revisão ${rotuloDaRevisao(revisao.numero)} de ${rotulo('disciplina', revisao.disciplina)}`;
    const impacto = contexto ? impactoDaRevisao(dados.itens, revisao, contexto) : Number(revisao.impacto) || 0;
    return pendencia(
      'revisao',
      `${nome} para aprovar${revisao.autorNome ? `, de ${revisao.autorNome}` : ''}: impacto de ${formatarReais(impacto)}${comSelo}`,
      revisao.id,
      { textoSimples: `${nome} para aprovar` },
    );
  });
}

/** 6. Itens comprados acima do preço de mercado, nas compras do período. */
function pendenciasDePrecoAcima(dados, contexto, periodo, comSelo) {
  if (!contexto) return [];
  return itensCompradosAcimaDoPreco(dados, contexto, periodo).map((achado) => pendencia(
    'preco-acima',
    `${achado.descricao}: pago ${formatarReais(achado.precoPago)} por ${achado.unidade}, referência ${formatarReais(achado.precoDeReferencia)}${comSelo}`,
    achado.compra,
    { textoSimples: `${achado.descricao} comprado acima do preço de referência${comSelo}` },
  ));
}

/** 7. Etapas em andamento sem foto na semana. */
function pendenciasDeFoto(dados, periodo, locais) {
  return etapasSemFotoNaSemana(dados.etapas, dados.fotos, periodo).map((etapa) => pendencia(
    'etapa-sem-foto', `Sem foto na semana: ${rotuloDaEtapa(etapa, locais)}`, etapa.id,
  ));
}

/** 8. Material das etapas que começam na semana seguinte e ainda não foi comprado. */
function pendenciasDeMaterial(dados, periodo, locais) {
  const comprado = custoReal({ compras: dados.compras, itens: dados.itens }).quantidadePorItem;
  const lista = [];
  for (const etapa of etapasQueComecamNaSemanaSeguinte(dados.etapas, periodo)) {
    const faltam = (dados.itens || [])
      .filter((item) => itemAtivo(item) && item.etapa === etapa.id && item.categoria !== 'mao-de-obra')
      .map((item) => ({
        item: item.id, descricao: item.descricao, unidade: item.unidade,
        falta: (Number(item.quantidade) || 0) - (comprado[item.id] ?? 0),
      }))
      .filter((linha) => linha.falta > 1e-9);
    if (faltam.length === 0) continue;
    const nomes = faltam.slice(0, 3).map((f) => `${f.descricao} (${`${formatarQuantidade(f.falta)} ${f.unidade ?? ''}`.trim()})`);
    const resto = faltam.length > 3 ? ` e mais ${faltam.length - 3}` : '';
    lista.push(pendencia(
      'material-a-comprar',
      `Comprar para ${rotuloDaEtapa(etapa, locais)}, que começa em ${formatarDiaCurto(etapa.inicioPrevisto)}: ${nomes.join(', ')}${resto}`,
      etapa.id,
      { itens: faltam },
    ));
  }
  return lista;
}

/**
 * Lista do que falta para fechar a semana, montada só com os dados da obra.
 * Cada pendência tem `texto` (completo, para quem pode ver preço e loja) e `textoSimples`
 * (sem valor em reais e sem nome de loja, para quem prepara o fechamento sem essa permissão).
 * @param {{obra: Obra, locais?: object[], etapas?: object[], itens?: object[], medicoes?: object[],
 *   equipe?: object[], combinados?: object[], presencas?: object[], vales?: object[], pagamentos?: object[],
 *   compras?: object[], cotacoes?: object[], propostas?: object[], revisoes?: object[], fotos?: object[],
 *   fechamentos?: Fechamento[]}} dados
 * @param {{hoje: string, agora: string, contexto?: ContextoDePreco, periodo?: {de: string, ate: string}}} opcoes
 *   hoje: dia do fechamento; agora: instante ISO (para a regra das 2 horas)
 * @returns {Array<Pendencia & {textoSimples: string, pessoa?: string, itens?: object[]}>}
 */
export function pendenciasDaSemana(dados, opcoes) {
  const periodo = opcoes.periodo ?? periodoDoFechamento(dados.fechamentos, opcoes.hoje);
  const ateDaFolha = diaDeFechamentoMaisRecente(dados.obra, ehDia(opcoes.hoje) ? opcoes.hoje : periodo.ate);
  const contexto = opcoes.contexto;
  const locais = porId(dados.locais);
  const etapas = porId(dados.etapas);
  const nomeDaEtapa = (id) => (etapas.has(id) ? rotuloDaEtapa(etapas.get(id), locais) : 'etapa');
  const comSelo = contexto?.exemplo !== false ? ` (${SELO_PRECO_DE_EXEMPLO})` : '';
  return [
    ...pendenciasDeMedicao(dados, nomeDaEtapa),
    ...pendenciasDePagamento(dados, ateDaFolha),
    ...pendenciasDeCompraSemNota(dados),
    ...pendenciasDeCotacao(dados, opcoes.agora),
    ...pendenciasDeRevisao(dados, contexto, comSelo),
    ...pendenciasDePrecoAcima(dados, contexto, periodo, comSelo),
    ...pendenciasDeFoto(dados, periodo, locais),
    ...pendenciasDeMaterial(dados, periodo, locais),
  ];
}

/**
 * A mesma lista para quem não pode ver preço nem loja: só tipo, texto simples e alvo.
 * @param {Array<Pendencia & {textoSimples?: string}>} pendencias
 * @returns {Pendencia[]}
 */
export function pendenciasSemValores(pendencias) {
  return (pendencias || []).map((p) => ({ tipo: p.tipo, texto: p.textoSimples ?? p.texto, alvo: p.alvo }));
}

function travar(valor) {
  if (valor && typeof valor === 'object') {
    for (const parte of Object.values(valor)) travar(parte);
    Object.freeze(valor);
  }
  return valor;
}

/**
 * Cópia congelada da planilha: independente dos dados de origem e travada contra mudança.
 * "Atualizar planilha" grava esta cópia; ela continua igual depois de qualquer compra nova.
 * @param {object} planilha resultado de planilha() em orcamento.js
 * @returns {object}
 */
export function congelarPlanilha(planilha) {
  return travar(JSON.parse(JSON.stringify(planilha)));
}

/**
 * Documento do fechamento da semana, numerado (semana 1, semana 2…), com a lista e a cópia da planilha.
 * @param {{obra: Obra, fechamentos: Fechamento[], pendencias: Pendencia[], planilha: object,
 *   hoje: string, agora: string, novoId: () => string, periodo?: {de: string, ate: string}}} dados
 * @returns {Fechamento}
 */
export function montarFechamento(dados) {
  const periodo = dados.periodo ?? periodoDoFechamento(dados.fechamentos, dados.hoje);
  return {
    id: dados.novoId(),
    obra: dados.obra.id,
    semana: proximaSemana(dados.fechamentos),
    de: periodo.de,
    ate: periodo.ate,
    pendencias: JSON.parse(JSON.stringify(dados.pendencias || [])),
    planilha: congelarPlanilha(dados.planilha),
    relatorio: null,
    fechadoEm: dados.agora,
    criadoEm: dados.agora,
  };
}

/**
 * Números do relatório da semana: gasto da semana, total gasto × orçado, andamento e fotos do período.
 * @param {object} dados os mesmos de planilha(), mais `fotos`
 * @param {{de: string, ate: string}} periodo
 * @param {ContextoDePreco} contexto
 * @returns {{periodo: {de: string, ate: string}, gastoDaSemana: {compras: number, pagamentos: number, vales: number, total: number},
 *   totalGasto: number, orcado: number, saldo: number, avanco: number, percentualConfirmado: number,
 *   fotos: object[], exemplo: boolean, selo: string}}
 */
export function resumoDaSemana(dados, periodo, contexto) {
  const p = montarPlanilha(dados, contexto);
  return {
    periodo: { de: periodo.de, ate: periodo.ate },
    gastoDaSemana: gastoDoPeriodo(dados, periodo),
    totalGasto: p.resumo.realizado,
    orcado: p.resumo.orcado,
    saldo: p.resumo.saldo,
    avanco: p.resumo.avanco,
    percentualConfirmado: p.resumo.percentualConfirmado,
    fotos: (dados.fotos || []).filter((f) => vale(f) && FOTOS_DE_ANDAMENTO.includes(f.tipo) && noPeriodo(diaDoInstante(f.quando), periodo)),
    exemplo: p.exemplo,
    selo: p.selo,
  };
}
