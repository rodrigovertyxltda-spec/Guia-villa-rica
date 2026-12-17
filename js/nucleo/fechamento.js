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
import { emEstimativa } from './fase.js';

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
 * Dia em que a obra começa a contar para o fechamento: semana de antes dele não é oferecida nem cobrada.
 * - Obra comum: o dia em que a obra foi criada (criadoEm).
 * - Obra que nasceu como estimativa e foi iniciada depois (obra.iniciadaEm, js/nucleo/fase.js): o dia do toque em
 *   "Iniciar a obra". O tempo em que ela foi só estimativa não fica devendo semana.
 * - Obra de exemplo (obra.exemplo): mostra uma obra que já está andando. Ela é carregada hoje, mas o início previsto
 *   e os lançamentos dela (compra, presença, pedido, foto) vêm com datas de antes do carregamento: vale o mais cedo
 *   desses dias, para a semana dela fechar no dia em que for carregada, como a de uma obra em andamento.
 * A obra do pacote conta a partir do primeiro lançamento (veja deveAvisarFechamento).
 * @param {Obra} obra
 * @param {{pedidos?: object[], compras?: object[], presencas?: object[], fotos?: object[]}|null} [lancamentos]
 * @returns {string|null}
 */
export function diaDoComecoDaObra(obra, lancamentos) {
  const criada = diaDoInstante(obra?.iniciadaEm) || diaDoInstante(obra?.criadoEm);
  if (obra?.exemplo !== true) return criada;
  const dias = [criada, ehDia(obra.inicioPrevisto) ? obra.inicioPrevisto : null];
  for (const doc of listaDeLancamentos(lancamentos)) {
    dias.push(diaDoInstante(doc.data) || diaDoInstante(doc.dia) || diaDoInstante(doc.quando) || diaDoInstante(doc.criadoEm));
  }
  return dias.filter(Boolean).reduce((cedo, dia) => (cedo === null || dia < cedo ? dia : cedo), null);
}

/**
 * Dia da semana (0 = domingo … 6 = sábado) e hora ('HH:MM') do fechamento da obra. O titular escolhe
 * (obras.diaFechamento e obras.horaFechamento); sem escolha, ou com valor que não vale, fica sexta, 16h.
 * @param {Obra} obra
 * @returns {{dia: number, hora: string}}
 */
export function momentoDoFechamento(obra) {
  const dia = Number.isInteger(obra?.diaFechamento) && obra.diaFechamento >= 0 && obra.diaFechamento <= 6
    ? obra.diaFechamento : DIA_DE_FECHAMENTO_PADRAO;
  return { dia, hora: horaValida(obra?.horaFechamento) ? obra.horaFechamento : HORA_DE_FECHAMENTO_PADRAO };
}

/**
 * A hora é 'HH:MM', de 00:00 a 23:59?
 * @param {unknown} hora
 * @returns {boolean}
 */
export function horaValida(hora) {
  return typeof hora === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora);
}

/**
 * Dia e hora do aparelho como as regras do fechamento pedem: { hoje: 'AAAA-MM-DD', hora: 'HH:MM' }.
 * @param {string} hoje o dia local (tempo.diaLocal())
 * @param {{hora: number, minuto: number}} horaLocal tempo.horaLocal()
 */
export function agoraDoFechamento(hoje, horaLocal) {
  const doisDigitos = (n) => String(Number(n) || 0).padStart(2, '0');
  return { hoje, hora: `${doisDigitos(horaLocal?.hora)}:${doisDigitos(horaLocal?.minuto)}` };
}

/**
 * O dia de fechamento mais recente que já chegou, contando a hora: na sexta antes das 16h ainda vale a sexta
 * anterior; a partir das 16h, a sexta de hoje.
 * @param {Obra} obra
 * @param {{hoje: string, hora: string}} agora dia e hora ('HH:MM') do aparelho
 * @returns {string}
 */
export function diaMarcadoMaisRecente(obra, agora) {
  const { dia, hora } = momentoDoFechamento(obra);
  const diaMarcado = diaDaSemanaAnterior(agora.hoje, dia);
  return diaMarcado === agora.hoje && String(agora.hora ?? '') < hora ? somarDias(diaMarcado, -7) : diaMarcado;
}

/**
 * Diz se o app deve mostrar o aviso de fechar a semana: no dia e na hora que o titular
 * escolheu (padrão: sexta, 16h) e em todo dia depois dele, até alguém fechar.
 * A obra do pacote de conteúdo (obra.pacote) só entra no aviso depois do primeiro lançamento (pedido, compra,
 * presença ou foto): obra que veio pronta e ainda não foi usada não cobra fechamento de ninguém, e as
 * semanas de antes do primeiro lançamento não ficam devendo. A obra de exemplo conta do dia em que começou
 * (diaDoComecoDaObra), não do dia em que foi carregada.
 * A obra que ainda é só estimativa (js/nucleo/fase.js) não avisa: a semana só existe depois de "Iniciar a obra", e
 * conta do dia em que ela foi iniciada.
 * @param {Obra} obra
 * @param {Fechamento[]} fechamentos
 * @param {{hoje: string, hora: string}} agora dia e hora ('HH:MM') do aparelho
 * @param {{pedidos?: object[], compras?: object[], presencas?: object[], fotos?: object[]}} [lancamentos]
 *   o que a obra já tem; só é olhado na obra do pacote (sem ele, a obra do pacote não avisa) e na de exemplo
 * @returns {{avisar: boolean, diaMarcado: string, atrasado: boolean}}
 */
export function deveAvisarFechamento(obra, fechamentos, agora, lancamentos) {
  const diaMarcado = diaMarcadoMaisRecente(obra, agora);
  const resposta = { avisar: false, diaMarcado, atrasado: agora.hoje > diaMarcado };
  if (obra?.situacao === 'fechada') return resposta;
  if (emEstimativa(obra)) return resposta;
  let criada = diaDoComecoDaObra(obra, lancamentos);
  if (obra?.pacote === true) {
    if (!temLancamento(lancamentos)) return resposta;
    // Para a obra do pacote, a conta começa no primeiro lançamento, não no dia em que o pacote foi carregado.
    criada = diaDoPrimeiroLancamento(lancamentos) || criada;
  }
  if (criada && criada > diaMarcado) return resposta;
  if (semanaJaFechada(fechamentos, diaMarcado)) return resposta;
  return { ...resposta, avisar: true };
}

/**
 * O último fechamento já cobre o dia marcado? Cobre quando foi fechado nele ou depois dele, e também quando a semana
 * que ele fechou (o dia marcado dele, `diaMarcado`) tem menos de 7 dias até este: o titular que muda o dia do
 * fechamento (de sexta para sábado, por exemplo) não fecha nem paga duas semanas em menos de uma semana.
 */
export function semanaJaFechada(fechamentos, diaMarcado) {
  const ultimo = ultimoFechamento(fechamentos);
  if (!ultimo) return false;
  if (ehDia(ultimo.ate) && ultimo.ate >= diaMarcado) return true;
  return ehDia(ultimo.diaMarcado) && ehDia(diaMarcado) && ultimo.diaMarcado > somarDias(diaMarcado, -7);
}

/**
 * Chave do gasto de Tijolos do app do fechamento: uma por obra e por semana (o dia marcado que a semana fecha).
 * Com a mesma chave o débito acontece uma vez só (js/permissoes.js, gastar).
 * @param {string} obraId
 * @param {string} diaMarcado
 * @returns {string}
 */
export function alvoDoFechamento(obraId, diaMarcado) {
  return `fechamentos/${obraId}/${diaMarcado}`;
}

/**
 * A semana que o toque em "Atualizar planilha" fecha agora.
 * - A semana é a do dia marcado mais recente (dia e hora): na sexta a partir das 16h, a que termina hoje; no
 *   sábado e na segunda (ninguém fechou), ainda a de sexta.
 * - Se o último fechamento já cobre esse dia, a semana já foi fechada: fechar de novo não grava outra cópia e
 *   não gasta. A próxima fecha no dia marcado seguinte.
 * - `desde` é o instante do último fechamento: o lançamento que chega depois dele entra na semana aberta, com a
 *   data real (mesmo que a data seja de um dia da semana fechada).
 * @param {Obra} obra
 * @param {Fechamento[]} fechamentos
 * @param {{hoje: string, hora: string}} agora
 * @param {{pedidos?: object[], compras?: object[], presencas?: object[], fotos?: object[]}|null} [lancamentos]
 *   o que a obra já tem; só é olhado na obra de exemplo (diaDoComecoDaObra)
 * - `antesDaObra`: o dia marcado mais recente é de antes da obra existir (obra criada na segunda, sexta antes das
 *   16h): não há semana para fechar ainda; a primeira fecha em `proximoDia`. A obra de exemplo conta do dia em que
 *   começou (início previsto e lançamentos com data de antes do carregamento), não do dia em que foi carregada.
 * @returns {{semana: number, periodo: {de: string, ate: string, primeiro: boolean}, diaMarcado: string,
 *   proximoDia: string, jaFechada: boolean, antesDaObra: boolean, ultimo: Fechamento|null, alvo: string, desde: string|null}}
 */
export function semanaParaFechar(obra, fechamentos, agora, lancamentos) {
  const diaMarcado = diaMarcadoMaisRecente(obra, agora);
  const ultimo = ultimoFechamento(fechamentos);
  const criada = diaDoComecoDaObra(obra, lancamentos);
  return {
    semana: proximaSemana(fechamentos),
    periodo: periodoDoFechamento(fechamentos, agora.hoje),
    diaMarcado,
    proximoDia: somarDias(diaMarcado, 7),
    jaFechada: semanaJaFechada(fechamentos, diaMarcado),
    antesDaObra: Boolean(!ultimo && obra?.pacote !== true && criada && criada > diaMarcado),
    ultimo,
    alvo: alvoDoFechamento(obra?.id ?? '', diaMarcado),
    desde: ultimo?.fechadoEm ?? null,
  };
}

function instante(texto) {
  const ms = typeof texto === 'string' ? Date.parse(texto) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

/**
 * O lançamento entra na semana aberta? Com fechamento anterior (`desde`) e com a hora em que o lançamento chegou,
 * vale a chegada: o que chegou depois do último fechamento entra, mesmo com data de um dia da semana fechada
 * (semana fechada não é reaberta); o que chegou antes já entrou na semana dele. Sem essas horas, vale a data.
 */
function entraNaSemana(dia, chegada, periodo, desde) {
  const fechou = instante(desde);
  const chegou = instante(chegada);
  if (fechou !== null && chegou !== null) return chegou > fechou;
  return noPeriodo(dia, periodo);
}

/**
 * Compras, pagamentos pagos, vales e fotos que entram na semana aberta (veja entraNaSemana).
 * No primeiro fechamento da obra (sem `desde`), o dinheiro (compras, pagamentos e vales) entra todo, qualquer que
 * seja a data: o que foi lançado com data de antes dos últimos 7 dias não fica fora de todas as semanas (a soma dos
 * "gastos da semana" fecha com o total gasto). As fotos continuam pela data.
 * @param {{compras?: object[], pagamentos?: object[], vales?: object[], fotos?: object[]}} dados
 * @param {{de: string, ate: string}} periodo
 * @param {string|null} [desde] instante do último fechamento
 * @returns {{compras: object[], pagamentos: object[], vales: object[], fotos: object[]}}
 */
export function lancamentosDaSemana(dados, periodo, desde = null) {
  const primeira = instante(desde) === null;
  // Primeira semana: o que já chegou entra, qualquer que seja a data; o que não tem hora de chegada, até o fim do
  // período (pela data, como antes: o que tem data depois dele fica para a semana seguinte, sem contar duas vezes).
  const doDinheiro = (chegada) => (primeira ? { de: null, ate: instante(chegada) === null ? periodo.ate : null } : periodo);
  return {
    compras: (dados?.compras || []).filter((c) => vale(c) && entraNaSemana(diaDoInstante(c.data), c.criadoEm, doDinheiro(c.criadoEm), desde)),
    pagamentos: (dados?.pagamentos || []).filter((p) => vale(p) && p.situacao === 'pago'
      && entraNaSemana(diaDoInstante(p.pagoEm), p.pagoEm, doDinheiro(p.pagoEm), desde)),
    vales: (dados?.vales || []).filter((v) => vale(v) && entraNaSemana(diaDoInstante(v.dia), v.criadoEm, doDinheiro(v.criadoEm), desde)),
    fotos: (dados?.fotos || []).filter((f) => vale(f) && entraNaSemana(diaDoInstante(f.quando), f.criadoEm ?? f.quando, periodo, desde)),
  };
}

// Período aberto nas duas pontas: o que já foi escolhido por lancamentosDaSemana passa inteiro pelas contas.
const TODO_O_PERIODO = Object.freeze({ de: null, ate: null });

/**
 * Total gasto guardado no último fechamento (0 sem fechamento). null quando o último fechamento chegou de outro
 * aparelho pela sincronização: o total gasto não sai do aparelho de quem fechou (dados.copiaParaEnviar).
 */
function totalGastoAte(fechamentos) {
  const ultimo = ultimoFechamento(fechamentos);
  if (!ultimo) return 0;
  const guardado = ultimo.resumo && Number.isFinite(ultimo.resumo.totalGasto) ? ultimo.resumo.totalGasto : ultimo.planilha?.resumo?.realizado;
  if (guardado === null || guardado === undefined) return null;
  return Number(guardado) || 0;
}

function ajustesDaSemana(realizado, ateOUltimo, daSemana) {
  return ateOUltimo === null ? 0 : realizado - ateOUltimo - daSemana;
}

function desdeDe(dados, opcoes) {
  if (opcoes && opcoes.desde !== undefined) return opcoes.desde;
  return ultimoFechamento(dados?.fechamentos)?.fechadoEm ?? null;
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
 * 2. Pagamentos da equipe: a folha de agora, uma pendência por pessoa com valor em aberto.
 * A folha de agora usa o período de cada pessoa (desde o último pagamento PAGO dela), até o dia de
 * fechamento mais recente: fechar a semana sem pagar não tira ninguém desta lista. Um "a pagar" de uma
 * semana que ficou para trás não reserva nada: o que ele trazia já está no valor de agora (uma vez só); a
 * pendência aponta para o "a pagar" mais novo da pessoa, quando há.
 */
function pendenciasDePagamento(dados, ateDaFolha, hoje) {
  const periodo = { ate: ateDaFolha };
  if (!dados.equipe || dados.equipe.length === 0) return [];
  const aPagar = (dados.pagamentos || []).filter((p) => vale(p) && p.situacao === 'a-pagar')
    .sort((a, b) => String(b.periodo?.ate ?? '').localeCompare(String(a.periodo?.ate ?? '')));
  const lista = [];
  for (const pessoa of calcularFolha(dados, periodo, { diaFechamento: dados.obra?.diaFechamento, hoje }).pessoas) {
    if (!pessoa.calculada || pessoa.bruto <= 0) continue;
    const rascunho = aPagar.find((p) => p.pessoa === pessoa.pessoa);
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

/** 6. Itens comprados acima do preço de mercado, nas compras que entram na semana. */
function pendenciasDePrecoAcima(dados, contexto, daSemana, comSelo) {
  if (!contexto) return [];
  return itensCompradosAcimaDoPreco({ ...dados, compras: daSemana.compras }, contexto, TODO_O_PERIODO).map((achado) => pendencia(
    'preco-acima',
    `${achado.descricao}: pago ${formatarReais(achado.precoPago)} por ${achado.unidade}, referência ${formatarReais(achado.precoDeReferencia)}${comSelo}`,
    achado.compra,
    { textoSimples: `${achado.descricao} comprado acima do preço de referência${comSelo}` },
  ));
}

/** 7. Etapas em andamento sem foto na semana. */
function pendenciasDeFoto(dados, daSemana, locais) {
  return etapasSemFotoNaSemana(dados.etapas, daSemana.fotos, TODO_O_PERIODO).map((etapa) => pendencia(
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
 * @param {{hoje: string, agora: string, contexto?: ContextoDePreco, periodo?: {de: string, ate: string}, desde?: string|null}} opcoes
 *   hoje: dia do fechamento; agora: instante ISO (para a regra das 2 horas); desde: instante do último fechamento
 *   (padrão: o fechadoEm do último de dados.fechamentos): compra e foto que chegaram depois dele entram na semana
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
  const daSemana = lancamentosDaSemana(dados, periodo, desdeDe(dados, opcoes));
  return [
    ...pendenciasDeMedicao(dados, nomeDaEtapa),
    ...pendenciasDePagamento(dados, ateDaFolha, ehDia(opcoes.hoje) ? opcoes.hoje : undefined),
    ...pendenciasDeCompraSemNota(dados),
    ...pendenciasDeCotacao(dados, opcoes.agora),
    ...pendenciasDeRevisao(dados, contexto, comSelo),
    ...pendenciasDePrecoAcima(dados, contexto, daSemana, comSelo),
    ...pendenciasDeFoto(dados, daSemana, locais),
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
 * `diaMarcado`: o dia marcado da semana que este fechamento fecha (veja semanaJaFechada).
 * @param {{obra: Obra, fechamentos: Fechamento[], pendencias: Pendencia[], planilha: object,
 *   hoje: string, agora: string, novoId: () => string, periodo?: {de: string, ate: string}, diaMarcado?: string}} dados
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
    diaMarcado: ehDia(dados.diaMarcado) ? dados.diaMarcado : null,
    pendencias: JSON.parse(JSON.stringify(dados.pendencias || [])),
    planilha: congelarPlanilha(dados.planilha),
    relatorio: null,
    fechadoEm: dados.agora,
    criadoEm: dados.agora,
  };
}

/**
 * Números do relatório da semana: gasto da semana, total gasto × orçado, andamento e fotos do período.
 * O gasto e as fotos da semana seguem a mesma regra da lista (veja lancamentosDaSemana): o que chegou depois do
 * último fechamento entra na semana aberta, com a data real.
 * @param {object} dados os mesmos de planilha(), mais `fotos` e, se houver, `fechamentos`
 * @param {{de: string, ate: string}} periodo
 * @param {ContextoDePreco} contexto
 * @param {{desde?: string|null}} [opcoes] desde: instante do último fechamento (padrão: o de dados.fechamentos)
 * `gastoDaSemana.ajustes`: o que mudou no total gasto por causa de semanas já fechadas (devolução registrada depois,
 * vale apagado, compra corrigida): total gasto de agora − total gasto do último fechamento − total da semana. Com
 * ele, a soma das semanas (total + ajustes) fecha com o total gasto.
 * @returns {{periodo: {de: string, ate: string}, gastoDaSemana: {compras: number, pagamentos: number, vales: number, total: number, ajustes: number},
 *   totalGasto: number, orcado: number, saldo: number, avanco: number, percentualConfirmado: number,
 *   fotos: object[], exemplo: boolean, selo: string}}
 */
export function resumoDaSemana(dados, periodo, contexto, opcoes = {}) {
  const p = montarPlanilha(dados, contexto);
  const daSemana = lancamentosDaSemana(dados, periodo, desdeDe(dados, opcoes));
  const gasto = gastoDoPeriodo(daSemana, TODO_O_PERIODO);
  return {
    periodo: { de: periodo.de, ate: periodo.ate },
    // Sem o total do último fechamento (veio de outro aparelho), não dá para saber o que mudou: ajustes 0.
    gastoDaSemana: { ...gasto, ajustes: ajustesDaSemana(Number(p.resumo.realizado) || 0, totalGastoAte(dados?.fechamentos), gasto.total) },
    totalGasto: p.resumo.realizado,
    orcado: p.resumo.orcado,
    saldo: p.resumo.saldo,
    avanco: p.resumo.avanco,
    percentualConfirmado: p.resumo.percentualConfirmado,
    fotos: daSemana.fotos.filter((f) => FOTOS_DE_ANDAMENTO.includes(f.tipo))
      .sort((a, b) => String(a.quando ?? '').localeCompare(String(b.quando ?? ''))),
    exemplo: p.exemplo,
    selo: p.selo,
  };
}
