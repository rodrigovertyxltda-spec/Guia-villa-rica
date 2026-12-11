// Comunidade: as regras de forma da moderação (desenho, seções 5.5 e 5.6). Motivos de denúncia, recusas, ações,
// prazos, quem pode revisar e a máquina de situações. Sem limiares (quantas denúncias escondem, quantas remoções
// suspendem): esses ficam só no servidor (servidor/comunidade/moderacao-regras.mjs). A IA não entra aqui.
// Puro: sem tela, sem banco, sem rede, sem relógio. Roda no Node e no navegador.

import { ehObjeto, lista, msDe, somarHoras } from './comunidade-comum.js';

/** O que pode ser denunciado. */
export const ALVOS = Object.freeze(['publicacao', 'comentario', 'perfil', 'conversa', 'mensagem']);

const TODOS = ALVOS;
const congelarMotivo = (id, grave, escondePerfil, alvos) => Object.freeze({ id, grave, escondePerfil, alvos: Object.freeze([...alvos]) });

/**
 * Os motivos de denúncia (iguais a `motivosDeDenuncia` de dados/comunidade-listas.json; o texto de tela vem de lá e de
 * `denunciar.motivo.<id>`). `escondePerfil`: o perfil inteiro pode sumir antes da equipe olhar (só menor de idade e
 * golpe, 5.6); nos outros, só o item.
 */
export const MOTIVOS = Object.freeze([
  congelarMotivo('endereco-placa-menor', true, false, ['publicacao', 'comentario', 'perfil', 'mensagem']),
  congelarMotivo('golpe', true, true, TODOS),
  congelarMotivo('violencia-nudez-odio', true, false, TODOS),
  congelarMotivo('ameaca-assedio', true, false, TODOS),
  congelarMotivo('menor-de-idade', true, true, ['perfil', 'conversa']),
  congelarMotivo('perfil-falso', false, false, ['perfil', 'conversa']),
  congelarMotivo('venda-insistente', false, false, TODOS),
  congelarMotivo('foto-sem-permissao', false, false, ['publicacao', 'perfil', 'mensagem']),
  congelarMotivo('zomba-de-pessoa', false, false, ['publicacao', 'comentario', 'mensagem']),
  congelarMotivo('julga-preco', false, false, ['publicacao', 'comentario']),
  congelarMotivo('gambiarra-perigosa', false, false, ['publicacao', 'comentario']),
  congelarMotivo('copia-de-terceiros', false, false, ['publicacao']),
  congelarMotivo('outro', false, false, TODOS),
]);

/** Os códigos de recusa (o texto para a pessoa está em `recusa.<id>`). */
export const RECUSAS = Object.freeze([
  'humilha-pessoa', 'expoe-sem-permissao', 'preconceito', 'conteudo-sexual', 'violencia', 'marca-ou-personagem',
  'imagem-que-nao-e-sua', 'dica-perigosa', 'julga-preco', 'contato-ou-endereco', 'propaganda', 'menor-na-foto',
  'se-passa-por-outro', 'fora-do-assunto',
]);

/** As decisões da equipe. */
export const ACOES = Object.freeze(['aprovar', 'recusar', 'ocultar', 'etiquetar', 'remover', 'suspender', 'banir', 'manter']);

/** Metas do serviço, em horas (não são promessa na tela). */
export const PRAZOS_EM_HORAS = Object.freeze({ fila: 24, denunciaGrave: 24, denuncia: 72, revisao: 72 });

/** As situações de cada coisa que passa pela equipe (4.3). */
export const SITUACOES = Object.freeze({
  publicacao: Object.freeze(['em-analise', 'publicada', 'recusada', 'oculta', 'removida', 'apagada']),
  comentario: Object.freeze(['em-analise', 'publicado', 'recusado', 'escondido', 'apagado']),
  perfil: Object.freeze(['em-analise', 'aprovado', 'recusado', 'oculto', 'saiu', 'suspenso']),
});

const motivoDe = (id) => MOTIVOS.find((m) => m.id === id) ?? null;

/** O motivo é grave (análise em até 24 horas, sobe na fila)? */
export function ehGrave(motivo) {
  const m = motivoDe(ehObjeto(motivo) ? motivo.motivo ?? motivo.id : motivo);
  return Boolean(m && m.grave);
}

/** Os motivos que aparecem para denunciar este tipo de alvo. */
export function motivosDoAlvo(alvoTipo) {
  return MOTIVOS.filter((m) => m.alvos.includes(alvoTipo)).map((m) => m.id);
}

/** O motivo pode esconder o perfil inteiro antes da equipe olhar (só menor de idade e golpe)? */
export function escondePerfil(motivo) {
  return Boolean(motivoDe(motivo)?.escondePerfil);
}

/**
 * O prazo (instante ISO) de um item: denúncia grave 24 horas, denúncia 72, revisão 72, fila normal 24.
 * @param {{ origem?: string, motivo?: string, grave?: boolean, criadoEm: string }} item
 */
export function prazoDa(item) {
  if (!ehObjeto(item) || msDe(item.criadoEm) === null) return null;
  const origem = item.origem ?? (item.motivo ? 'denuncia' : 'novo');
  let horas = PRAZOS_EM_HORAS.fila;
  if (origem === 'denuncia') horas = item.grave === true || ehGrave(item.motivo) ? PRAZOS_EM_HORAS.denunciaGrave : PRAZOS_EM_HORAS.denuncia;
  else if (origem === 'revisao') horas = PRAZOS_EM_HORAS.revisao;
  return somarHoras(item.criadoEm, horas);
}

/**
 * Este moderador pode responder a revisão desta decisão? Só outra pessoa da equipe (não quem decidiu) e só com
 * revisão pedida e ainda sem resposta.
 * @returns {{ pode: boolean, motivo: null | 'mesmo-moderador' | 'sem-pedido' | 'ja-revista' }}
 */
export function podeRevisar(decisao, moderador) {
  if (!ehObjeto(decisao) || !ehObjeto(decisao.revisao) || !decisao.revisao.pedidaEm) return { pode: false, motivo: 'sem-pedido' };
  if (decisao.revisao.resultado) return { pode: false, motivo: 'ja-revista' };
  if (!moderador || moderador === decisao.moderador) return { pode: false, motivo: 'mesmo-moderador' };
  return { pode: true, motivo: null };
}

/**
 * Pode pedir revisão? Uma vez por decisão para cada lado (o autor do alvo e quem denunciou), e só uma revisão aberta
 * de cada vez. "Manter" de uma denúncia também pode ser revisto (por quem denunciou).
 * @param {object} decisao com `revisao` (a aberta ou a última) e `pediram` (['autor' | 'denunciante'])
 * @param {'autor' | 'denunciante'} lado
 */
export function podePedirRevisao(decisao, lado) {
  if (!ehObjeto(decisao) || !ACOES.includes(decisao.acao) || !['autor', 'denunciante'].includes(lado)) return false;
  if (lista(decisao.pediram).includes(lado)) return false;
  if (ehObjeto(decisao.revisao) && decisao.revisao.pedidaEm && !decisao.revisao.resultado) return false;
  if (decisao.acao === 'aprovar' && lado === 'autor') return false;
  return true;
}

// Transições: [ação][situação de agora] → situação nova. `null`: não pode.
const TRANSICOES = {
  publicacao: {
    aprovar: { 'em-analise': 'publicada', recusada: 'publicada', oculta: 'publicada', removida: 'publicada' },
    recusar: { 'em-analise': 'recusada' },
    ocultar: { publicada: 'oculta', 'em-analise': 'oculta' },
    etiquetar: { publicada: 'publicada', 'em-analise': 'publicada' },
    remover: { publicada: 'removida', oculta: 'removida', 'em-analise': 'removida' },
    esconder: { publicada: 'oculta' },
    apagar: { 'em-analise': 'apagada', publicada: 'apagada', recusada: 'apagada', oculta: 'apagada', removida: 'apagada' },
  },
  comentario: {
    aprovar: { 'em-analise': 'publicado', recusado: 'publicado', escondido: 'publicado' },
    recusar: { 'em-analise': 'recusado' },
    ocultar: { publicado: 'escondido', 'em-analise': 'escondido' },
    remover: { publicado: 'escondido', 'em-analise': 'escondido' },
    esconder: { publicado: 'escondido', 'em-analise': 'escondido' },
    apagar: { 'em-analise': 'apagado', publicado: 'apagado', recusado: 'apagado', escondido: 'apagado' },
  },
  perfil: {
    aprovar: { 'em-analise': 'aprovado', recusado: 'aprovado', oculto: 'aprovado', suspenso: 'aprovado' },
    recusar: { 'em-analise': 'recusado', aprovado: 'recusado' },
    ocultar: { aprovado: 'oculto', 'em-analise': 'oculto' },
    esconder: { aprovado: 'oculto', 'em-analise': 'oculto' },
    suspender: { aprovado: 'suspenso', 'em-analise': 'suspenso', oculto: 'suspenso' },
    sair: { aprovado: 'saiu', 'em-analise': 'saiu', recusado: 'saiu', oculto: 'saiu' },
  },
};

/**
 * A situação depois de uma ação. Além das decisões (ACOES), entende `esconder` (denúncia escondeu na hora), `apagar`
 * (o autor apagou) e `sair` (perfil saiu). `manter` devolve a situação de antes (`anterior`) quando o item tinha sido
 * escondido na hora, sem marca; senão, fica como está. `banir` no perfil devolve `apagado` (o perfil é apagado, 5.11).
 * @param {string} situacao
 * @param {string} acao
 * @param {{ alvo?: 'publicacao' | 'comentario' | 'perfil', anterior?: string }} [o]
 * @returns {string | null} null = a ação não vale nesta situação
 */
export function proximaSituacao(situacao, acao, { alvo = 'publicacao', anterior = null } = {}) {
  const situacoes = SITUACOES[alvo];
  if (!situacoes || !situacoes.includes(situacao)) return null;
  if (acao === 'manter') {
    const escondida = situacao === 'oculta' || situacao === 'escondido' || situacao === 'oculto';
    return escondida && anterior && situacoes.includes(anterior) ? anterior : situacao;
  }
  if (acao === 'banir') return alvo === 'perfil' ? 'apagado' : null;
  if (acao === 'suspender' && alvo !== 'perfil') return null;
  return TRANSICOES[alvo][acao]?.[situacao] ?? null;
}

/**
 * A ordem da fila, só por regra (nunca por IA): denúncia grave primeiro, depois o prazo mais perto, depois perfil
 * novo, e por último quem já teve item aprovado; empate pelo mais antigo e pelo id.
 */
export function ordenarFila(itens) {
  const chave = (x) => ({
    grave: x.grave === true ? 0 : 1,
    prazo: msDe(x.prazo) ?? Number.MAX_SAFE_INTEGER,
    perfilNovo: x.origem === 'perfil-novo' ? 0 : 1,
    historico: x.autorComHistorico === true ? 1 : 0,
    criado: msDe(x.criadoEm) ?? Number.MAX_SAFE_INTEGER,
    id: String(x.id ?? ''),
  });
  return lista(itens).filter(ehObjeto).map((x) => ({ x, k: chave(x) }))
    .sort((a, b) => a.k.grave - b.k.grave || a.k.prazo - b.k.prazo || a.k.perfilNovo - b.k.perfilNovo || a.k.historico - b.k.historico
      || a.k.criado - b.k.criado || (a.k.id < b.k.id ? -1 : a.k.id > b.k.id ? 1 : 0))
    .map((c) => c.x);
}
