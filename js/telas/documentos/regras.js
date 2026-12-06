// Regras da documentação da obra (seção 5.2), sem tela e sem banco: a situação de cada passo e o lembrete por data.
// Quem chama passa os documentos já lidos e o dia de hoje (js/tempo.js); nada aqui lê o relógio.

/** Situações de um passo, na ordem em que aparecem na escolha. */
export const SITUACOES = Object.freeze(['a-fazer', 'em-andamento', 'feito', 'nao-se-aplica']);

/** Nome de cada situação na tela. */
export const NOMES_DAS_SITUACOES = Object.freeze({
  'a-fazer': 'A fazer',
  'em-andamento': 'Em andamento',
  feito: 'Feito',
  'nao-se-aplica': 'Não se aplica',
});

/** Tom da etiqueta de cada situação (ui.etiqueta). */
export const TOM_DA_SITUACAO = Object.freeze({
  'a-fazer': 'neutro',
  'em-andamento': 'alerta',
  feito: 'ok',
  'nao-se-aplica': 'neutro',
});

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** true para "AAAA-MM-DD" de um dia que existe. */
export function diaValido(texto) {
  if (typeof texto !== 'string' || !DIA.test(texto)) return false;
  const [a, m, d] = texto.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const ultimo = [31, (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return d <= ultimo;
}

/** A situação gravada, ou "a fazer" quando o passo ainda não tem registro (ou o registro veio com outra palavra). */
export function situacaoDe(doc) {
  return doc && SITUACOES.includes(doc.situacao) ? doc.situacao : 'a-fazer';
}

/**
 * O registro que vale para um tipo de passo: o mais recente que não foi removido.
 * (Duas pessoas podem ter criado o registro do mesmo passo em aparelhos diferentes antes de sincronizar.)
 */
export function registroDoPasso(docs, tipo) {
  const doTipo = (docs || []).filter((d) => d && !d.removido && d.tipo === tipo);
  if (!doTipo.length) return null;
  return doTipo.sort((a, b) => String(b.atualizadoEm || b.criadoEm || '').localeCompare(String(a.atualizadoEm || a.criadoEm || '')))[0];
}

/**
 * Os passos da base (dados/documentacao.json) com o registro e a situação de cada um, na ordem da base.
 * @param {{passos: {tipo: string, nome: string, oQueE: string, quemEmite: string}[]}} base
 * @param {object[]} docs documentos da coleção "documentos" desta obra
 * @returns {{passo: object, doc: object|null, situacao: string}[]}
 */
export function passosDaObra(base, docs) {
  return ((base && base.passos) || []).map((passo) => {
    const doc = registroDoPasso(docs, passo.tipo);
    return { passo, doc, situacao: situacaoDe(doc) };
  });
}

/** Quantos passos estão feitos, sem contar os que "não se aplicam". */
export function contagem(passos) {
  const valem = passos.filter((p) => p.situacao !== 'nao-se-aplica');
  return { feitos: valem.filter((p) => p.situacao === 'feito').length, total: valem.length };
}

/**
 * O lembrete do passo aparece hoje? Aparece na data digitada e depois dela, até a pessoa marcar "visto" ou mudar a
 * situação do passo. Trocar a data liga o lembrete de novo.
 * Campos do registro: lembrarEm (dia), lembreteVisto (o lembrarEm que a pessoa marcou como visto) e
 * situacaoNoLembrete (a situação do passo quando a data foi escolhida).
 * @param {object|null} doc registro do passo
 * @param {string} hoje "AAAA-MM-DD" (tempo.diaLocal())
 */
export function lembreteDeHoje(doc, hoje) {
  if (!doc || doc.removido || !diaValido(doc.lembrarEm) || !diaValido(hoje)) return false;
  if (doc.lembrarEm > hoje) return false;
  if (doc.lembreteVisto === doc.lembrarEm) return false;
  if (doc.situacaoNoLembrete && doc.situacaoNoLembrete !== situacaoDe(doc)) return false;
  return true;
}

/**
 * O lembrete parou porque a situação do passo mudou depois que a data foi escolhida (lembreteDeHoje não mostra mais).
 * @param {object|null} doc registro do passo
 */
export function lembreteParado(doc) {
  return Boolean(doc && !doc.removido && diaValido(doc.lembrarEm) && doc.situacaoNoLembrete && doc.situacaoNoLembrete !== situacaoDe(doc));
}

/** Mudanças no registro ao escolher a data do lembrete (liga de novo, mesmo que a data anterior já tenha sido vista). */
export function mudancasDoLembrete(doc, dia) {
  return { lembrarEm: dia, lembreteVisto: null, situacaoNoLembrete: situacaoDe(doc) };
}

/** Mudanças no registro ao anexar o documento: o passo vira "feito" (a pessoa pode mudar depois). */
export function mudancasDoAnexo(arquivoId, nome) {
  return { arquivo: arquivoId, arquivoNome: String(nome || '').slice(0, 120), situacao: 'feito' };
}
