// Cronograma: fila de fotos, efeito de cada foto na etapa, sugestão de avanço,
// avanço da obra, datas das etapas e as listas usadas no fechamento da semana.

import { vale, porId } from './modelo.js';
import { arredondar, limitarPercentual } from './dinheiro.js';
import { ehDia, somarDias, noPeriodo, diaDoInstante, semanaSeguinte } from './datas.js';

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
