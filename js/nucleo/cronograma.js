// Cronograma: fila de fotos, efeito de cada foto na etapa, sugestão de avanço,
// avanço da obra, datas das etapas e as listas usadas no fechamento da semana.

import { vale, porId } from './modelo.js';
import { arredondar, limitarPercentual } from './dinheiro.js';
import { ehDia, somarDias, noPeriodo, diaDoInstante, semanaSeguinte, diasEntre } from './datas.js';

/** @typedef {import('./modelo.js').Etapa} Etapa */
/** @typedef {import('./modelo.js').Local} Local */
/** @typedef {import('./modelo.js').Foto} Foto */

/** A sugestão sobe de 10 em 10 pontos. */
export const PASSO_DA_SUGESTAO = 10;
/** A sugestão nunca passa de 90. */
export const TETO_DA_SUGESTAO = 90;
/** Sem foto de conclusão, a etapa para em 99. */
export const TETO_SEM_CONCLUSAO = 99;

/** Tipos de foto que mostram o andamento da etapa. */
export const FOTOS_DE_ANDAMENTO = Object.freeze(['inicio', 'andamento', 'conclusao']);

/**
 * Etapas na ordem de tela: pela ordem do local e depois pela ordem da etapa.
 * @param {Etapa[]} etapas
 * @param {Local[]} [locais]
 * @returns {Etapa[]}
 */
export function ordenarEtapas(etapas, locais) {
  const mapa = porId(locais);
  const ordemDoLocal = (etapa) => mapa.get(etapa.local)?.ordem ?? Number.MAX_SAFE_INTEGER;
  return (etapas || []).filter(vale).slice().sort((a, b) =>
    ordemDoLocal(a) - ordemDoLocal(b)
    || (a.ordem ?? 0) - (b.ordem ?? 0)
    || String(a.nome ?? '').localeCompare(String(b.nome ?? ''), 'pt-BR')
    || String(a.id).localeCompare(String(b.id)));
}

/**
 * 'Quarto 1 · Reboco'.
 * @param {Etapa} etapa
 * @param {Local[]|Map<string, Local>} [locais]
 * @returns {string}
 */
export function rotuloDaEtapa(etapa, locais) {
  const mapa = locais instanceof Map ? locais : porId(locais);
  const local = mapa.get(etapa.local);
  const nome = etapa.nome || etapa.servico || '';
  return local && local.nome ? `${local.nome} · ${nome}` : nome;
}

/**
 * Percentual atual da etapa, de 0 a 100. Etapa concluída vale 100.
 * @param {Etapa} etapa
 * @returns {number}
 */
export function percentualDaEtapa(etapa) {
  if (!etapa) return 0;
  if (etapa.situacao === 'concluida') return 100;
  return limitarPercentual(etapa.percentual ?? 0);
}

/**
 * Sugestão de avanço para a próxima foto: último percentual mais 10 pontos, até 90.
 * Nunca sugere menos do que a etapa já tem.
 * @param {number} ultimo
 * @returns {number}
 */
export function sugerirPercentual(ultimo) {
  const atual = arredondar(limitarPercentual(ultimo));
  return Math.max(atual, Math.min(TETO_DA_SUGESTAO, atual + PASSO_DA_SUGESTAO));
}

/**
 * Fila de "Fotos da obra": primeiro só as etapas em andamento, uma por vez;
 * as não iniciadas ficam à parte, para a pergunta "começar outra etapa?".
 * @param {Etapa[]} etapas
 * @param {Local[]} [locais]
 * @returns {{
 *   emAndamento: Array<{etapa: string, local: string, rotulo: string, percentual: number, sugestao: number, cobreInstalacoes: boolean}>,
 *   naoIniciadas: Array<{etapa: string, local: string, rotulo: string, percentual: number, sugestao: number, cobreInstalacoes: boolean}>
 * }}
 */
export function filaDeFotos(etapas, locais) {
  const mapa = porId(locais);
  const entrada = (etapa) => ({
    etapa: etapa.id,
    local: etapa.local,
    rotulo: rotuloDaEtapa(etapa, mapa),
    percentual: percentualDaEtapa(etapa),
    sugestao: sugerirPercentual(percentualDaEtapa(etapa)),
    cobreInstalacoes: etapa.cobreInstalacoes === true,
  });
  const ordenadas = ordenarEtapas(etapas, locais);
  return {
    emAndamento: ordenadas.filter((e) => e.situacao === 'em-andamento').map(entrada),
    naoIniciadas: ordenadas.filter((e) => e.situacao === 'nao-iniciada').map(entrada),
  };
}

/**
 * O que cada tipo de foto faz com a etapa. Devolve uma etapa nova.
 * - inicio: põe em andamento (o percentual não muda);
 * - andamento: grava o percentual informado, no máximo 99, e põe em andamento se ainda não estava;
 * - conclusao: conclui e leva a 100 (é o único caminho para 100);
 * - embutidos: não muda a etapa (a foto vai para a memória da casa).
 * @param {Etapa} etapa
 * @param {'inicio'|'andamento'|'conclusao'|'embutidos'} tipo
 * @param {number|null} [percentualInformado]
 * @returns {Etapa}
 */
export function efeitoDaFoto(etapa, tipo, percentualInformado) {
  switch (tipo) {
    case 'inicio':
      if (etapa.situacao !== 'nao-iniciada') return { ...etapa };
      return { ...etapa, situacao: 'em-andamento', percentual: arredondar(limitarPercentual(etapa.percentual ?? 0)) };
    case 'andamento': {
      if (etapa.situacao === 'concluida') return { ...etapa };
      const informado = Number(percentualInformado);
      const temNumero = percentualInformado !== null && percentualInformado !== undefined
        && percentualInformado !== '' && Number.isFinite(informado);
      const percentual = temNumero
        ? Math.min(TETO_SEM_CONCLUSAO, arredondar(limitarPercentual(informado)))
        : Math.min(TETO_SEM_CONCLUSAO, arredondar(limitarPercentual(etapa.percentual ?? 0)));
      return { ...etapa, situacao: 'em-andamento', percentual };
    }
    case 'conclusao': {
      // A foto de conclusão confirma a etapa: a marca "feita à mão" (se havia) sai.
      const { feitaAMao: _marca, ...semMarca } = etapa;
      return { ...semMarca, situacao: 'concluida', percentual: 100 };
    }
    case 'embutidos':
      return { ...etapa };
    default:
      throw new Error(`tipo de foto desconhecido: ${String(tipo)}`);
  }
}

/**
 * "Marcar como feita" (revisão 3, achado 4): a etapa concluída à mão, sem a foto de conclusão. O andamento continua
 * sendo o da etapa (situação e percentual): a etapa feita à mão vale 100, como a concluída pela foto, e entra igual no
 * avanço da obra, no painel e no Feito/Agora/Depois. O que ela era antes fica em `feitaAMao.antes`, para "Desfazer"
 * voltar exatamente ao mesmo ponto. Etapa já concluída não muda.
 * @param {Etapa} etapa
 * @param {{quando: string, por: string|null}} o
 * @returns {Etapa}
 */
export function marcarEtapaFeita(etapa, { quando = null, por = null } = {}) {
  if (!etapa || etapa.situacao === 'concluida') return { ...etapa };
  const situacao = ['nao-iniciada', 'em-andamento'].includes(etapa.situacao) ? etapa.situacao : 'nao-iniciada';
  return {
    ...etapa,
    situacao: 'concluida',
    percentual: 100,
    feitaAMao: { quando, por, antes: { situacao, percentual: Math.min(TETO_SEM_CONCLUSAO, arredondar(limitarPercentual(etapa.percentual ?? 0))) } },
  };
}

/**
 * A etapa foi marcada como feita à mão (e ainda está concluída)? Só essa se desfaz: a concluída pela foto de conclusão
 * ou pela medição tem o caminho dela (a foto fica no registro).
 * @param {Etapa} etapa
 * @returns {boolean}
 */
export function feitaAMao(etapa) {
  return Boolean(etapa && etapa.situacao === 'concluida' && etapa.feitaAMao && typeof etapa.feitaAMao === 'object');
}

/**
 * "Desfazer": a etapa volta para o que era antes de "Marcar como feita" (situação e percentual). Etapa que não foi
 * feita à mão não muda.
 * @param {Etapa} etapa
 * @returns {Etapa}
 */
export function desfazerEtapaFeita(etapa) {
  if (!feitaAMao(etapa)) return { ...etapa };
  const { feitaAMao: marca, ...resto } = etapa;
  const antes = marca.antes || {};
  const situacao = ['nao-iniciada', 'em-andamento'].includes(antes.situacao) ? antes.situacao : 'em-andamento';
  const percentual = Math.min(TETO_SEM_CONCLUSAO, arredondar(limitarPercentual(antes.percentual ?? 0)));
  return { ...resto, situacao, percentual };
}

/** As duas instalações que ficam escondidas: cada uma pede a sua foto de embutidos. */
export const INSTALACOES_EMBUTIDAS = Object.freeze(['eletrica', 'hidraulica']);

// Serviços que escondem canos e fios (seção 5.7): reboco (e emboço), contrapiso, forro, gesso e drywall.
const COBRE_INSTALACOES = /\b(reboco|emboco|contrapiso|contra-piso|forro|gesso|drywall)\b/;

/**
 * A etapa, pelo nome, esconde canos e fios (reboco, contrapiso, forro, gesso…)? É assim que a carga do pacote
 * marca `cobreInstalacoes` (o pacote não traz esse campo).
 * @param {string} nome
 * @returns {boolean}
 */
export function etapaCobreInstalacoes(nome) {
  const texto = String(nome ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return COBRE_INSTALACOES.test(texto);
}

/**
 * Instalações que ainda não têm foto de embutidos nesta etapa: ['eletrica', 'hidraulica'], só uma, ou nenhuma.
 * Foto de embutidos antiga, sem a instalação escrita, vale para as duas.
 * @param {Etapa} etapa
 * @param {Foto[]} fotos
 * @returns {string[]}
 */
export function embutidosQueFaltam(etapa, fotos) {
  if (!etapa) return [];
  const daEtapa = (fotos || []).filter((f) => vale(f) && f.etapa === etapa.id && f.tipo === 'embutidos');
  if (daEtapa.some((f) => !INSTALACOES_EMBUTIDAS.includes(f.instalacao))) return [];
  return INSTALACOES_EMBUTIDAS.filter((i) => !daEtapa.some((f) => f.instalacao === i));
}

/**
 * Diz se, antes desta etapa, o app deve pedir as fotos da elétrica e da hidráulica embutidas:
 * a etapa cobre instalações e ainda falta a foto de alguma das duas.
 * @param {Etapa} etapa
 * @param {Foto[]} fotos
 * @returns {boolean}
 */
export function pedeFotosDeEmbutidos(etapa, fotos) {
  if (!etapa || etapa.cobreInstalacoes !== true) return false;
  return embutidosQueFaltam(etapa, fotos).length > 0;
}

/**
 * Avanço da obra: média dos percentuais das etapas, com peso igual ao valor orçado de cada uma.
 * Se a soma dos valores for zero, todas pesam igual.
 * @param {Etapa[]} etapas
 * @param {Record<string, number>} [orcadoPorEtapa] centavos por id de etapa
 * @returns {number} percentual inteiro de 0 a 100
 */
export function avancoDaObra(etapas, orcadoPorEtapa = {}) {
  const validas = (etapas || []).filter(vale);
  if (validas.length === 0) return 0;
  const peso = (etapa) => {
    const valor = Number(orcadoPorEtapa?.[etapa.id]);
    return Number.isFinite(valor) && valor > 0 ? valor : 0;
  };
  const somaDosPesos = validas.reduce((soma, etapa) => soma + peso(etapa), 0);
  if (somaDosPesos === 0) {
    return arredondar(validas.reduce((soma, etapa) => soma + percentualDaEtapa(etapa), 0) / validas.length);
  }
  const ponderado = validas.reduce((soma, etapa) => soma + percentualDaEtapa(etapa) * peso(etapa), 0);
  return arredondar(ponderado / somaDosPesos);
}

/**
 * Datas das etapas a partir do início previsto da obra, da ordem e da duração.
 * Etapas com a mesma ordem começam juntas; a ordem seguinte começa no dia depois
 * do fim da mais longa da ordem anterior. Duração mínima: 1 dia.
 * Devolve as etapas na mesma sequência em que vieram, com inicioPrevisto e fimPrevisto.
 * @param {Etapa[]} etapas
 * @param {string} inicioPrevisto dia de início da obra
 * @returns {Etapa[]}
 */
export function datasDasEtapas(etapas, inicioPrevisto) {
  const lista = etapas || [];
  if (!ehDia(inicioPrevisto)) {
    return lista.map((etapa) => ({ ...etapa, inicioPrevisto: null, fimPrevisto: null }));
  }
  const duracao = (etapa) => Math.max(1, Math.ceil(Number(etapa.duracaoDias) || 1));
  const ordens = [...new Set(lista.filter(vale).map((e) => e.ordem ?? 0))].sort((a, b) => a - b);
  const inicioDaOrdem = new Map();
  let cursor = inicioPrevisto;
  for (const ordem of ordens) {
    inicioDaOrdem.set(ordem, cursor);
    const maior = Math.max(...lista.filter((e) => vale(e) && (e.ordem ?? 0) === ordem).map(duracao));
    cursor = somarDias(cursor, maior);
  }
  return lista.map((etapa) => {
    if (!vale(etapa)) return { ...etapa };
    const inicio = inicioDaOrdem.get(etapa.ordem ?? 0);
    return { ...etapa, inicioPrevisto: inicio, fimPrevisto: somarDias(inicio, duracao(etapa) - 1) };
  });
}

/**
 * Último dia previsto entre as etapas, ou null.
 * @param {Etapa[]} etapas
 * @returns {string|null}
 */
export function fimPrevistoDaObra(etapas) {
  const fins = (etapas || []).filter(vale).map((e) => e.fimPrevisto).filter(ehDia).sort();
  return fins.length ? fins[fins.length - 1] : null;
}

/**
 * Etapas em andamento que não receberam foto de início, de andamento ou de conclusão no período.
 * @param {Etapa[]} etapas
 * @param {Foto[]} fotos
 * @param {{de: string|null, ate: string}} periodo
 * @returns {Etapa[]}
 */
export function etapasSemFotoNaSemana(etapas, fotos, periodo) {
  const comFoto = new Set();
  for (const foto of fotos || []) {
    if (!vale(foto) || !FOTOS_DE_ANDAMENTO.includes(foto.tipo)) continue;
    if (noPeriodo(diaDoInstante(foto.quando), periodo)) comFoto.add(foto.etapa);
  }
  return (etapas || []).filter((e) => vale(e) && e.situacao === 'em-andamento' && !comFoto.has(e.id));
}

/**
 * Etapas ainda não iniciadas com início previsto nos sete dias depois do fim do período.
 * @param {Etapa[]} etapas
 * @param {{ate: string}} periodo
 * @returns {Etapa[]}
 */
export function etapasQueComecamNaSemanaSeguinte(etapas, periodo) {
  if (!periodo || !ehDia(periodo.ate)) return [];
  const seguinte = semanaSeguinte(periodo);
  return (etapas || []).filter((e) => vale(e) && e.situacao === 'nao-iniciada' && noPeriodo(e.inicioPrevisto, seguinte));
}

/**
 * Mapa local × etapa do cronograma: uma linha por local, uma coluna por serviço.
 * @param {Etapa[]} etapas
 * @param {Local[]} locais
 * @returns {{
 *   colunas: Array<{servico: string, nome: string}>,
 *   linhas: Array<{local: string, nome: string, celulas: Array<{etapa: string, situacao: string, percentual: number}|null>}>
 * }}
 */
export function mapaLocalEtapa(etapas, locais) {
  const validas = (etapas || []).filter(vale);
  const chave = (etapa) => etapa.servico || etapa.nome || etapa.id;
  const colunas = [];
  const vistas = new Set();
  for (const etapa of validas.slice().sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))) {
    if (vistas.has(chave(etapa))) continue;
    vistas.add(chave(etapa));
    colunas.push({ servico: chave(etapa), nome: etapa.nome || etapa.servico || '' });
  }
  const linhas = (locais || []).filter(vale).slice().sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((local) => ({
    local: local.id,
    nome: local.nome,
    celulas: colunas.map((coluna) => {
      const etapa = validas.find((e) => e.local === local.id && chave(e) === coluna.servico);
      return etapa ? { etapa: etapa.id, situacao: etapa.situacao, percentual: percentualDaEtapa(etapa) } : null;
    }),
  }));
  return { colunas, linhas };
}

// ───────────────────────── a previsão ajustada pelo andamento real ─────────────────────────
// Pedido do dono, 13/12/2026 ("o algoritmo vai alimentando e ajustando o cronograma"): a previsão original fica como
// está; ao lado, uma previsão ajustada pelo ritmo que a obra mostrou nas etapas já terminadas. Só mostra: nenhuma data
// de etapa muda.

/** O ritmo observado nunca passa destes limites (0,8: 20% mais rápido; 2: o dobro do tempo). */
export const RITMO_MINIMO = 0.8;
export const RITMO_MAXIMO = 2;

const dataDoInstante = (instante) => (typeof instante === 'string' && instante.length >= 10 ? diaDoInstante(instante) : null);

/** Dias previstos da etapa: das datas previstas; sem elas, a duração. */
export function diasPrevistosDaEtapa(etapa) {
  if (!etapa) return 0;
  if (ehDia(etapa.inicioPrevisto) && ehDia(etapa.fimPrevisto) && etapa.fimPrevisto >= etapa.inicioPrevisto) {
    return diasEntre(etapa.inicioPrevisto, etapa.fimPrevisto) + 1;
  }
  return Math.max(1, Math.ceil(Number(etapa.duracaoDias) || 1));
}

/**
 * As datas reais de uma etapa, pelo que o app já registrou: fotos com a etapa (início, andamento, conclusão), medições
 * e o "Marcar como feita". Início: o primeiro registro; fim (só da etapa concluída): a foto de conclusão, a marca de
 * feita, a medição de 100% ou, sem eles, o último registro. Sem registro de início, o início previsto.
 * @param {Etapa} etapa
 * @param {{fotos?: Foto[], medicoes?: object[]}} [registros]
 * @returns {{inicio: string|null, fim: string|null}}
 */
export function datasReaisDaEtapa(etapa, registros = {}) {
  if (!etapa) return { inicio: null, fim: null };
  const fotos = (registros.fotos || []).filter((f) => vale(f) && f.etapa === etapa.id && FOTOS_DE_ANDAMENTO.includes(f.tipo));
  const medicoes = (registros.medicoes || []).filter((m) => vale(m) && m.etapa === etapa.id);
  const dias = [
    ...fotos.map((f) => dataDoInstante(f.quando)),
    ...medicoes.map((m) => dataDoInstante(m.criadoEm || m.confirmadaEm)),
  ].filter(ehDia).sort();
  const inicio = dias[0] || (ehDia(etapa.inicioPrevisto) ? etapa.inicioPrevisto : null);
  if (etapa.situacao !== 'concluida') return { inicio, fim: null };
  const fins = [
    ...fotos.filter((f) => f.tipo === 'conclusao').map((f) => dataDoInstante(f.quando)),
    dataDoInstante(etapa.feitaAMao && etapa.feitaAMao.quando),
    ...medicoes.filter((m) => Number(m.percentual) >= 100).map((m) => dataDoInstante(m.confirmadaEm || m.criadoEm)),
  ].filter(ehDia).sort();
  const fim = fins[fins.length - 1] || dias[dias.length - 1] || null;
  return { inicio, fim: fim && inicio && fim < inicio ? inicio : fim };
}

/**
 * O ritmo da obra: dias reais ÷ dias previstos, somados nas etapas concluídas que têm as duas datas reais. Mais que 1:
 * a obra anda mais devagar que o previsto. Sempre de 0,8 a 2. Sem etapa medida: null.
 * @param {Etapa[]} etapas
 * @param {{fotos?: Foto[], medicoes?: object[]}} [registros]
 * @returns {{ritmo: number, bruto: number, medidas: number}|null}
 */
export function ritmoObservado(etapas, registros = {}) {
  let reais = 0;
  let previstos = 0;
  let medidas = 0;
  for (const etapa of (etapas || []).filter((e) => vale(e) && e.situacao === 'concluida')) {
    const { inicio, fim } = datasReaisDaEtapa(etapa, registros);
    if (!ehDia(inicio) || !ehDia(fim)) continue;
    reais += diasEntre(inicio, fim) + 1;
    previstos += diasPrevistosDaEtapa(etapa);
    medidas += 1;
  }
  if (!medidas || !previstos) return null;
  const bruto = reais / previstos;
  return { ritmo: Math.min(RITMO_MAXIMO, Math.max(RITMO_MINIMO, bruto)), bruto, medidas };
}

/**
 * A previsão ajustada do fim da obra: o que falta de cada etapa (dias previstos × o que falta do andamento), na ordem
 * das etapas (as da mesma ordem andam juntas: conta a maior), vezes o ritmo observado, a partir de hoje (ou do início
 * previsto do que falta, se for depois). Sem etapa terminada para medir o ritmo: null.
 * @param {Etapa[]} etapas
 * @param {{fotos?: Foto[], medicoes?: object[], hoje: string}} o
 * @returns {{fimOriginal: string|null, fimAjustado: string, ritmo: number, bruto: number, medidas: number,
 *   diasQueFaltam: number, diferenca: number|null}|null} diferenca: dias do ajustado menos o original
 */
export function previsaoAjustada(etapas, o = {}) {
  const hoje = o.hoje;
  if (!ehDia(hoje)) return null;
  const validas = (etapas || []).filter(vale);
  const r = ritmoObservado(validas, o);
  if (!r) return null;
  const fimOriginal = fimPrevistoDaObra(validas);
  const faltam = validas.filter((e) => e.situacao !== 'concluida');
  if (!faltam.length) {
    const fins = validas.map((e) => datasReaisDaEtapa(e, o).fim).filter(ehDia).sort();
    const fim = fins[fins.length - 1] || hoje;
    return { fimOriginal, fimAjustado: fim, ...r, diasQueFaltam: 0, diferenca: fimOriginal ? diasEntre(fimOriginal, fim) : null };
  }
  const porOrdem = new Map();
  for (const e of faltam) {
    const resto = diasPrevistosDaEtapa(e) * (1 - percentualDaEtapa(e) / 100);
    const ordem = e.ordem ?? 0;
    porOrdem.set(ordem, Math.max(porOrdem.get(ordem) || 0, resto));
  }
  const previstosQueFaltam = [...porOrdem.values()].reduce((s, d) => s + d, 0);
  const diasQueFaltam = Math.max(1, Math.ceil(previstosQueFaltam * r.ritmo - 1e-9));
  const emAndamento = faltam.some((e) => e.situacao === 'em-andamento');
  const proximoInicio = faltam.map((e) => e.inicioPrevisto).filter(ehDia).sort()[0] || null;
  const base = !emAndamento && proximoInicio && proximoInicio > hoje ? proximoInicio : hoje;
  const fimAjustado = somarDias(base, diasQueFaltam - 1);
  return { fimOriginal, fimAjustado, ...r, diasQueFaltam, diferenca: fimOriginal ? diasEntre(fimOriginal, fimAjustado) : null };
}
